import type { KeyboardEvent } from "react";

export function chatInputKeyDown(event: KeyboardEvent<HTMLTextAreaElement>, change: (value: string) => void): void {
  if (event.currentTarget.readOnly || event.currentTarget.disabled) return;
  if (event.key !== "Enter" || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
  if (event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (event.repeat) return;
  const input = event.currentTarget;
  if (event.ctrlKey || event.metaKey) {
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const next = input.value.slice(0, start) + "\n" + input.value.slice(end);
    if (input.maxLength >= 0 && next.length > input.maxLength) return;
    input.setRangeText("\n", start, end, "end");
    change(input.value);
  } else {
    input.form?.requestSubmit();
  }
}
