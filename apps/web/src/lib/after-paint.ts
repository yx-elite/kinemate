/** Resolves once the page has drawn what just changed, such as the message you sent: for work that holds the page up. */
export const afterPaint = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
