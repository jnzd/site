// Vim mode on an iPad with a hardware keyboard. Safari there does two things
// that get in vim's way, and this file works around both:
//
// 1. A held key repeats only sometimes: Safari repeats some keys and not
//    others, and none after insert mode. So outside insert mode Safari's own
//    repeats are dropped, and a held key (or Ctrl+key) is fed to vim again on a
//    timer, at the iPad's own pace, until that key or Ctrl is let go.
// 2. Holding a letter in a text field opens the accent picker (hold k, get
//    k's accents). So outside insert mode the editor is not editable, only
//    focusable; vim still gets every key.
//
// Insert mode is left to Safari. Nothing here runs elsewhere (?ipad=1 turns it
// on anywhere, for tests). To drop it: delete this file and its use in editor.src.js.
import { Compartment, Prec } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';
import { Vim, getCM } from '@replit/codemirror-vim';

const onIPad = /iPad|iPhone/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  || /[?&]ipad=1/.test(location.search);
const REPEAT_AFTER = 400, REPEAT_EVERY = 100; // ms, as the iPad's own repeat
const ARROWS = { ArrowUp: '<Up>', ArrowDown: '<Down>', ArrowLeft: '<Left>', ArrowRight: '<Right>' };
const editable = new Compartment();

class IPadVim {
  constructor(view) {
    this.view = view;
    this.timer = null;
    this.held = null; // { key, ctrl }
    this.stop = this.stop.bind(this);
    this.onMode = (e) => queueMicrotask(() => {
      const on = e.mode === 'insert' || e.mode === 'replace';
      if (on !== view.state.facet(EditorView.editable)) view.dispatch({ effects: editable.reconfigure(EditorView.editable.of(on)) });
    });
    addEventListener('blur', this.stop);
    // vim's own plugin makes its CodeMirror adapter after this one.
    queueMicrotask(() => { this.cm = getCM(view); this.cm?.on('vim-mode-change', this.onMode); });
  }
  outsideInsert() { const st = this.cm?.state.vim; return !!st && !st.insertMode; }
  stop() { clearTimeout(this.timer); clearInterval(this.timer); this.timer = null; this.held = null; }
  start(key, e) {
    this.held = { key: e.key.toLowerCase(), ctrl: e.ctrlKey };
    this.timer = setTimeout(() => {
      this.timer = setInterval(() => {
        if (!this.outsideInsert() || !this.view.hasFocus) return this.stop();
        Vim.handleKey(this.cm, key, 'user');
      }, REPEAT_EVERY);
    }, REPEAT_AFTER);
  }
  destroy() { this.stop(); this.cm?.off('vim-mode-change', this.onMode); removeEventListener('blur', this.stop); }
}

const plugin = ViewPlugin.fromClass(IPadVim, {
  eventHandlers: {
    keydown(e) {
      if (!this.outsideInsert()) return false;
      if (e.repeat) { e.preventDefault(); return true; } // Safari's own repeat
      this.stop();
      if (e.metaKey || e.altKey || e.isComposing) return false; // Cmd and Option are the iPad's
      const key = e.ctrlKey ? (e.key.length === 1 ? `<C-${e.key.toLowerCase()}>` : null) : e.key.length === 1 ? e.key : ARROWS[e.key];
      if (key) this.start(key, e);
      return false; // vim handles the press itself
    },
    // Only letting go of the held key (or of Ctrl, for Ctrl+key) stops it: the
    // key pressed before is often let go after the next one is down.
    keyup(e) {
      const k = e.key.toLowerCase();
      if (this.held && (k === this.held.key || (k === 'control' && this.held.ctrl))) this.stop();
      return false;
    },
    blur() { this.stop(); return false; },
  },
});

export const ipadVim = () => (onIPad ? [
  editable.of(EditorView.editable.of(false)),
  EditorView.contentAttributes.of({ tabindex: '0' }),
  Prec.highest(plugin),
] : []);
