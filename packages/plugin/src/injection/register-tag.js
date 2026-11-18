'use strict';

const TAG_NAME = 'generate_linkgrid';

function registerTag(hexo) {
  hexo.extend.tag.unregister(TAG_NAME);
  // Target pages replace this marker before rendering; other pages omit it.
  hexo.extend.tag.register(TAG_NAME, () => '');
}

module.exports = registerTag;
