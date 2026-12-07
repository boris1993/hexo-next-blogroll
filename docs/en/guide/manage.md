# Manage links

Sign in to the admin portal and open **Manage links**. Visitor submissions appear under **Pending review**. Once you approve a link, Hexo can fetch it on the next build.

## Find, approve and delete links

Use **Search links** to find a site by name, description or URL. Use **Status** to narrow the results.

| Status | Shows |
| --- | --- |
| **All** | Pending and approved links |
| **Pending review** | Links awaiting approval |
| **Approved** | Links available to the next build |
| **Deleted** | Links still available to restore |

- To review a submission, open the site's URL from the table. Click **Approve** on the links you want to publish.
- To reject a submission or take down an approved link, click **Delete** in its row. An approved link will disappear from the generated list the next time you publish the blog.
- To undo a deletion, switch to **Deleted** and click **Restore** within 30 days of deletion. A previously approved link is available to the next build. A previously pending link still needs approval. After 30 days, the link can no longer be restored.

For bulk changes, select multiple rows or use the checkbox in the table heading to select the current page. Then click **Approve**, **Delete** or **Restore**. Each action applies to eligible links in your selection. Changing the page or filters clears the selection.

## Import existing links

1. Open the Markdown source of your blogroll page and copy the complete `linkgrid` or `lg` blocks you want to import. You can paste several complete blocks at once.
2. In **Manage links**, click **Import links**, paste the blocks into **NexT linkgrid source**, and click **Import**.
3. In **Import results**, check the number of links imported and the skipped entries. New URLs are saved as **Approved**. If the dialog reports an invalid line, fix it and try again. The entire batch must pass validation before any link is saved.

You can paste this example as a complete block. Each row needs a site name and URL. The description and favicon are optional. The importer skips comments and `{% generate_linkgrid %}`. If your blocks use a custom delimiter, leave the tag arguments in place. [NexT Link Grid tag documentation](https://theme-next.js.org/docs/tag-plugins/link-grid)

```liquid
{% linkgrid %}
Trail Notes | https://notes.example.com/ | Hiking and reading notes | https://notes.example.com/favicon.ico
Garden Journal | https://garden.example.com/
% Import later | https://later.example.com/
{% generate_linkgrid %}
{% endlinkgrid %}
```

Exact URL matches are skipped, including duplicates in the pasted text and records already pending, approved or deleted. URL matching is case sensitive. Skipped records retain their existing details and status.

After closing **Import results**, you can dismiss any deployment prompt while you finish editing. Check that each corresponding link appears under **Approved**, then remove its handwritten row from the Markdown source. Keep the `{% generate_linkgrid %}` marker, the surrounding tags and any links you still want to maintain by hand. Save your edits and [publish the blog](publish.md) through your usual workflow to avoid displaying the same link twice.
