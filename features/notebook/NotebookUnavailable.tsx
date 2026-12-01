// What a number that failed to load shows: the way to its own page.
const NotebookUnavailable = ({ page }: { page: string }) => (
  <span className="text-sm text-muted-foreground">
    Could not load. See {page} ›
  </span>
);

export default NotebookUnavailable;
