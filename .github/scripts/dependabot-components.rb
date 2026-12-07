require 'json'
require 'open3'
require 'yaml'

COMPONENTS = {
  'docs' => 'docs',
  'packages/plugin' => 'plugin',
  'packages/server' => 'server'
}.freeze
DEPENDENCY_FIELDS = %w[dependencies devDependencies optionalDependencies].freeze

def git(*args)
  output, status = Open3.capture2('git', *args)
  raise "git #{args.first} failed" unless status.success?

  output
end

def component_for(path)
  COMPONENTS.find { |directory, _| path == directory || path.start_with?("#{directory}/") }&.last
end

def dependency_graph(lockfile, importer)
  packages = lockfile.fetch('packages')
  snapshots = lockfile.fetch('snapshots')
  graph = {}
  pending = DEPENDENCY_FIELDS.flat_map do |field|
    importer.fetch(field, {}).map { |name, dependency| [name, dependency.fetch('version')] }
  end

  until pending.empty?
    name, reference = pending.pop
    next if reference.start_with?('link:')

    # A normal reference is a version. An alias stores the full name and version.
    key = snapshots.key?("#{name}@#{reference}") ? "#{name}@#{reference}" : reference
    next if graph.key?(key)

    snapshot = snapshots.fetch(key)
    graph[key] = [packages.fetch(key.split('(', 2).first), snapshot]
    DEPENDENCY_FIELDS.each { |field| pending.concat(snapshot.fetch(field, {}).to_a) }
  end

  graph
end

def read_lockfile(revision)
  # pnpm can write a boot document before the project dependency graph.
  Psych.parse_stream(git('show', "#{revision}:pnpm-lock.yaml")).children.map do |document|
    stream = Psych::Nodes::Stream.new
    stream.children << document
    YAML.safe_load(stream.to_yaml)
  end
end

def changed_lockfile_components(base, head)
  before = read_lockfile(base)
  after = read_lockfile(head)
  earlier = before.pop
  later = after.pop
  sections = %w[importers packages snapshots]
  if before != after || earlier.except(*sections) != later.except(*sections)
    raise 'The shared pnpm settings or toolchain changed'
  end

  old_importers = earlier.fetch('importers')
  new_importers = later.fetch('importers')
  (old_importers.keys | new_importers.keys).filter_map do |path|
    old_importer = old_importers.fetch(path, {})
    new_importer = new_importers.fetch(path, {})
    next if old_importer == new_importer &&
            dependency_graph(earlier, old_importer) == dependency_graph(later, new_importer)

    component_for(path) || raise("Unknown lockfile importer: #{path}")
  end
end

base, head = ARGV
begin
  components = git('diff', '--name-only', '--no-renames', '-z', base, head).split("\0").flat_map do |path|
    case path
    when %r{\A\.github/workflows/[^/]+\.ya?ml\z}
      'workflows'
    when 'pnpm-lock.yaml'
      changed_lockfile_components(base, head)
    else
      component_for(path) || raise("Change outside the component directories: #{path}")
    end
  end
  puts JSON.generate(components.uniq.sort)
rescue KeyError, RuntimeError, Psych::Exception => error
  warn "Manual merge required: #{error.message}"
  puts '[]'
end
