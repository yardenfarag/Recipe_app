import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const landing = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../landing/index.html'), 'utf8');
const script = [...landing.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, code]) => code).find((code) => code.includes("'.reveal'"));

const SCREEN = 800;

/** The landing page's own script on a 10,000 px page: a section to fade in every 500 px, and the menu of sections. */
function open() {
  const listeners = {};
  const listen = (name, listener) => (listeners[name] ??= []).push(listener);
  const page = { y: 0, time: 1000 };
  function element(top, height = 100) {
    const classes = new Set();
    return {
      style: {},
      offsetWidth: 100,
      offsetHeight: height,
      classList: {
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
        contains: (name) => classes.has(name),
        toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
      },
      getBoundingClientRect: () => ({ top: top - page.y, bottom: top + height - page.y }),
      addEventListener() {},
      setAttribute() {},
      removeAttribute() {},
    };
  }
  const sections = Array.from({ length: 20 }, (_, index) => element(index * 500));
  const faq = element(7000);
  const mark = element(0);
  const links = [Object.assign(element(0), { hash: '#faq' })];
  const nav = Object.assign(element(0, 52), { querySelector: () => mark, querySelectorAll: () => links, scrollTo() {} });
  const window = {
    innerHeight: SCREEN,
    get scrollY() {
      return page.y;
    },
    addEventListener: listen,
  };
  let observer;
  window.IntersectionObserver = class {
    constructor(callback, options) {
      Object.assign(this, { callback, options, watched: new Set() });
      observer = this;
    }
    observe(el) {
      this.watched.add(el);
    }
    unobserve(el) {
      this.watched.delete(el);
    }
  };
  runInNewContext(script, {
    window,
    document: {
      getElementById: (id) => (id === 'faq' ? faq : id === 'year' ? {} : null),
      querySelectorAll: () => sections,
      querySelector: (selector) => ({ '.sections': nav, 'header.top': element(0, 90), '.cta': element(8500) })[selector],
      addEventListener: listen,
    },
    location: { hash: '' },
    IntersectionObserver: window.IntersectionObserver,
    requestAnimationFrame: (run) => run(),
    setTimeout: () => 0,
    clearTimeout() {},
  });
  const scrollTo = (y, after = 16) => {
    page.y = y;
    page.time += after;
    for (const listener of listeners.scroll) listener({ timeStamp: page.time });
  };
  return {
    scrollTo,
    press: (key) => listeners.keydown.forEach((listener) => listener({ key })),
    tap: () => listeners.click.forEach((listener) => listener({ target: { closest: () => links[0] } })),
    /** What the browser reports: the sections it sees. */
    see: (...indexes) =>
      observer.callback(indexes.map((index) => ({ target: sections[index], isIntersecting: true, boundingClientRect: sections[index].getBoundingClientRect() }))),
    margin: () => observer.options.rootMargin,
    hidden: () => sections.flatMap((section, index) => (section.classList.contains('is-visible') ? [] : [index])),
    fades: (index) => sections[index].style.transition !== 'none',
    menuAway: () => nav.classList.contains('is-away'),
  };
}

describe('sections fading in on the landing page (PIN-263)', () => {
  it('starts the fade before a section is on screen, and staggers a grid', () => {
    const page = open();
    expect(page.margin()).toBe('0px 0px 35% 0px');
    page.see(0, 1);
    expect(page.fades(1)).toBe(true);
    expect(page.hidden()).not.toContain(1);
  });

  it('leaves the fade alone at an ordinary speed', () => {
    const page = open();
    for (let y = 16; y <= 320; y += 16) page.scrollTo(y);
    expect(page.hidden()).toHaveLength(20);
  });

  it('has everything on screen there at once after a jump, and everything above it', () => {
    const page = open();
    page.scrollTo(5000, 3000);
    expect(Math.min(...page.hidden())).toBeGreaterThan((5000 + SCREEN) / 500);
    for (let index = 0; index <= 11; index++) expect(page.fades(index), `section ${index}`).toBe(false);
  });

  it('shows what the End key or a link to a section passes before it moves', () => {
    const end = open();
    end.press('End');
    expect(end.hidden()).toEqual([]);
    const link = open();
    link.tap();
    // #faq is at 7,000 px, and the screen it stops on ends at 7,800.
    expect(link.hidden()).toEqual([16, 17, 18, 19]);
  });
});

describe('the menu of sections (PIN-263)', () => {
  it('steps aside on the way down and comes back on the way up', () => {
    const page = open();
    page.scrollTo(60);
    expect(page.menuAway(), 'still under the header').toBe(false);
    page.scrollTo(600);
    expect(page.menuAway()).toBe(true);
    page.scrollTo(595);
    expect(page.menuAway(), 'a tiny move changes nothing').toBe(true);
    page.scrollTo(500);
    expect(page.menuAway()).toBe(false);
  });

  it('stays away from the buttons at the end of the page', () => {
    const page = open();
    page.scrollTo(9000);
    page.scrollTo(8800);
    expect(page.menuAway()).toBe(true);
    page.scrollTo(8000);
    expect(page.menuAway()).toBe(false);
  });
});
