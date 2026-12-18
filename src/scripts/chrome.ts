import { SITE } from '../data/site';

/* ————— Austin, TX live clock ————— */

function makeFormatter(): Intl.DateTimeFormat {
  const base: Intl.DateTimeFormatOptions = {
    timeZone: 'America/Chicago',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  };
  try {
    return new Intl.DateTimeFormat('en-US', { ...base, timeZoneName: 'shortOffset' });
  } catch {
    return new Intl.DateTimeFormat('en-US', { ...base, timeZoneName: 'short' });
  }
}

function initClock(): void {
  const targets = Array.from(document.querySelectorAll<HTMLElement>('[data-clock]'));
  if (targets.length === 0) return;
  const fmt = makeFormatter();

  const render = (): void => {
    const parts = fmt.formatToParts(new Date());
    const part = (type: string): string => parts.find((p) => p.type === type)?.value ?? '';
    const text = ` · ${part('hour')}:${part('minute')} ${part('timeZoneName')}`.trimEnd();
    for (const el of targets) {
      if (el.textContent !== text) el.textContent = text;
    }
  };

  let timer = 0;
  let interval = 0;
  const schedule = (): void => {
    clearTimeout(timer);
    clearInterval(interval);
    const untilNextMinute = 60_000 - (Date.now() % 60_000) + 50;
    timer = window.setTimeout(() => {
      render();
      interval = window.setInterval(render, 60_000);
    }, untilNextMinute);
  };

  render();
  schedule();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    render();
    schedule();
  });
}

/* ————— Copy email ————— */

function initCopyEmail(): void {
  const els = Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-copy]'));
  for (const el of els) {
    const addr = el.querySelector<HTMLElement>('.email-addr');
    const text = el.dataset.copy;
    if (!text || !addr) continue;

    let timer = 0;
    if (navigator.clipboard) {
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', `Copy email address ${text}`);
    }

    el.addEventListener('keydown', (e) => {
      if (e.key === ' ') {
        e.preventDefault();
        el.click();
      }
    });

    el.addEventListener('click', (e) => {
      if (!navigator.clipboard) return;
      e.preventDefault();
      navigator.clipboard.writeText(text).then(
        () => {
          clearTimeout(timer);
          addr.textContent = 'COPIED';
          el.classList.add('is-copied');
          timer = window.setTimeout(() => {
            addr.textContent = text;
            el.classList.remove('is-copied');
          }, 1400);
        },
        () => {
          location.href = el.href;
        }
      );
    });
  }
}

/* ————— Motion preference toggle ————— */

const MOTION_KEY = 'adam-motion';
const MOTION_RETURN = 'adam-motion-return';

function initMotionToggle(): void {
  const btn = document.querySelector<HTMLButtonElement>('[data-motion]');
  if (!btn) return;
  const reduced = document.documentElement.classList.contains('reduced');
  btn.textContent = reduced ? 'MOTION · REDUCED' : 'MOTION · FULL';
  btn.setAttribute(
    'aria-label',
    reduced ? 'Motion is reduced. Switch to full motion' : 'Motion is full. Switch to reduced motion'
  );
  btn.hidden = false;

  try {
    if (sessionStorage.getItem(MOTION_RETURN)) {
      sessionStorage.removeItem(MOTION_RETURN);
      btn.focus();
    }
  } catch {
    /* ignore storage errors */
  }

  btn.addEventListener('click', () => {
    try {
      localStorage.setItem(MOTION_KEY, reduced ? 'full' : 'reduced');
      sessionStorage.setItem(MOTION_RETURN, '1');
    } catch {
      /* ignore storage errors */
    }
    location.reload();
  });
}

/* ————— Native dialog message sheet (Formspree) ————— */

function errorFor(field: HTMLInputElement | HTMLTextAreaElement): string {
  const v = field.validity;
  if (v.valueMissing) return 'REQUIRED';
  if (v.typeMismatch && field.type === 'email') return 'ENTER A VALID EMAIL';
  return 'CHECK THIS FIELD';
}

function validate(form: HTMLFormElement): boolean {
  const fields = Array.from(form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea'));
  let firstBad: HTMLElement | null = null;
  for (const field of fields) {
    const ok = field.checkValidity();
    const slot = field.id ? document.getElementById(`${field.id}-error`) : null;
    if (ok) field.removeAttribute('aria-invalid');
    else field.setAttribute('aria-invalid', 'true');
    if (slot) slot.textContent = ok ? '' : errorFor(field);
    if (!ok && !firstBad) firstBad = field;
  }
  firstBad?.focus();
  return !firstBad;
}

async function submitMessage(form: HTMLFormElement): Promise<void> {
  const dialog = form.closest('dialog');
  const status = dialog?.querySelector<HTMLElement>('.form-status') ?? null;
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!validate(form)) return;

  const data = new FormData(form);
  const label = button?.textContent ?? 'Send';
  if (button) {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.replaceChildren(Object.assign(document.createElement('span'), { className: 'dot' }), 'Sending...');
  }
  if (status) status.textContent = '';

  try {
    const res = await fetch(SITE.formspreeMessageEndpoint, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: data,
    });
    if (!res.ok) throw new Error(String(res.status));
    form.reset();
    form.hidden = true;
    if (status) {
      status.textContent = "Sent. I'll write back soon.";
      status.focus();
    }
  } catch {
    if (status) {
      status.replaceChildren(
        "That didn't send. Email me directly at ",
        Object.assign(document.createElement('a'), { href: `mailto:${SITE.email}`, textContent: SITE.email })
      );
    }
  } finally {
    if (button) {
      button.disabled = false;
      button.removeAttribute('aria-busy');
      button.textContent = label;
    }
  }
}

function initModals(): void {
  const dialogs = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog.sheet'));
  if (dialogs.length === 0 || typeof HTMLDialogElement === 'undefined') return;

  for (const dialog of dialogs) {
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close();
    });

    dialog.addEventListener('close', () => {
      document.documentElement.classList.remove('modal-open');
      const form = dialog.querySelector<HTMLFormElement>('form[data-form]');
      if (form) {
        form.hidden = false;
        form.querySelectorAll<HTMLElement>('[aria-invalid]').forEach((f) => f.removeAttribute('aria-invalid'));
        form.querySelectorAll<HTMLElement>('.field-error').forEach((p) => (p.textContent = ''));
      }
      const status = dialog.querySelector<HTMLElement>('.form-status');
      if (status) status.textContent = '';
    });

    dialog.querySelectorAll<HTMLElement>('[data-close]').forEach((el) => {
      el.addEventListener('click', () => dialog.close());
    });

    const form = dialog.querySelector<HTMLFormElement>('form[data-form]');
    if (form) {
      form.noValidate = true;
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        void submitMessage(form);
      });
    }
  }

  document.querySelectorAll<HTMLElement>('[data-open]').forEach((trigger) => {
    trigger.addEventListener('click', (e) => {
      const id = trigger.dataset.open;
      const dialog = id ? (document.getElementById(id) as HTMLDialogElement | null) : null;
      if (!dialog || typeof dialog.showModal !== 'function') return;
      e.preventDefault();
      if (!dialog.open) {
        dialog.showModal();
        document.documentElement.classList.add('modal-open');
      }
    });
  });
}

/* ————— Code block copy chrome in MDX posts ————— */

function initCodeBlocks(): void {
  const pres = Array.from(document.querySelectorAll<HTMLPreElement>('.prose pre'));
  for (const pre of pres) {
    if (pre.parentElement?.classList.contains('code-wrap')) continue;
    const code = pre.querySelector('code');
    const lang = pre.dataset.language || code?.className.match(/language-([\w-]+)/)?.[1] || 'code';

    const wrap = document.createElement('div');
    wrap.className = 'code-wrap';

    const bar = document.createElement('div');
    bar.className = 'code-bar';

    const label = document.createElement('span');
    label.className = 'mono code-lang';
    label.textContent = lang;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mono code-copy';
    btn.textContent = 'Copy';

    let timer = 0;
    btn.addEventListener('click', () => {
      const raw = code?.textContent ?? pre.textContent ?? '';
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(raw).then(() => {
        clearTimeout(timer);
        btn.textContent = 'Copied';
        btn.classList.add('is-copied');
        timer = window.setTimeout(() => {
          btn.textContent = 'Copy';
          btn.classList.remove('is-copied');
        }, 1400);
      });
    });

    bar.append(label, btn);
    pre.parentNode?.insertBefore(wrap, pre);
    wrap.append(bar, pre);
  }
}

/* ————— Scroll-aware top header bar ————— */

function initHeaderScroll(): void {
  const bar = document.querySelector<HTMLElement>('.bar');
  if (!bar) return;
  const sync = (): void => {
    bar.classList.toggle('is-scrolled', window.scrollY > 36);
  };
  window.addEventListener('scroll', sync, { passive: true });
  sync();
}

/* ————— Boot ————— */

initHeaderScroll();
initClock();
initCopyEmail();
initMotionToggle();
initModals();
initCodeBlocks();
