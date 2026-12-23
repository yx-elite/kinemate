/** Whether this is Safari, on a Mac or a phone: no other browser has these events. */
export const isSafari = () => "GestureEvent" in window;
