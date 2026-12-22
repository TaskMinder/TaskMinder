export function init(): Promise<void> {
  $("#back-link").on("click", ev => {
    ev.preventDefault();
    history.back();
  });

  return Promise.resolve();
}
