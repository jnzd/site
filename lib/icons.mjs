// Small line icons for buttons (16x16, drawn with currentColor), so a row of
// buttons can be told apart at a glance.
const paths = {
  play: '<path d="M5 3.5v9l7.5-4.5z" fill="currentColor" stroke="none"/>',
  book: '<path d="M2.5 3.5c2-1 4-1 5.5.5v9c-1.5-1.5-3.5-1.5-5.5-.5zM13.5 3.5c-2-1-4-1-5.5.5v9c1.5-1.5 3.5-1.5 5.5-.5z"/>',
  pdf: '<path d="M4 1.5h5l3.5 3.5v9.5H4zM9 1.5V5h3.5"/><path d="M6 9.5h4.5M6 12h3"/>',
  slides: '<rect x="1.5" y="3.5" width="10" height="7" rx="1"/><path d="M4.5 13.5h10v-7"/>',
  talk: '<rect x="2" y="2" width="12" height="8" rx="1"/><path d="M8 10v2.5M5.5 14.5 8 12.5l2.5 2M5 7.5l2-2 1.5 1.5L11 4.5"/>',
  external: '<path d="M9 2.5h4.5V7M13.5 2.5 7.5 8.5M12 9.5v3.5H3V4h3.5"/>',
  code: '<path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5"/>',
  list: '<path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01"/>',
  mail: '<rect x="1.5" y="3.5" width="13" height="9.5" rx="1"/><path d="M2 4.5 8 9l6-4.5"/>',
  check: '<path d="M3 8.5 6.5 12 13 4.5"/>',
  cross: '<path d="M4 4l8 8M12 4l-8 8"/>',
  hand: '<path d="M6 9.2V2.6a1.1 1.1 0 0 1 2.2 0v4l3.9.8c.8.2 1.3.8 1.2 1.6l-.5 3.6c-.2 1.2-1 1.9-2.1 1.9H8.3c-.7 0-1.3-.3-1.7-.9L3.9 10.2c-.7-1.1.8-2.1 1.6-1.4z"/>',
  reset: '<path d="M3.2 6A5.3 5.3 0 1 1 2.7 9M3 2.5V6h3.5"/>',
  github: '<path stroke="none" fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/>',
  arrow: '<path d="M2.5 8h11M9.5 4l4 4-4 4"/>',
};
export const icon = (name) => `<svg class="icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
