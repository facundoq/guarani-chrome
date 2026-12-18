import {
  getPaginationHref,
  handlePaginationClick,
  NavigationTarget,
} from "./pagination_reload";

interface MockLinkOptions {
  href?: string | null;
  isPaginationLink?: boolean;
  disabledLi?: boolean;
  ariaDisabled?: string | null;
}

function makeMockLink(opts: MockLinkOptions) {
  const link = {
    href: opts.href ?? "",
    getAttribute(attr: string) {
      if (attr === "href") return opts.href ?? null;
      if (attr === "aria-disabled") return opts.ariaDisabled ?? null;
      return null;
    },
    closest(selector: string) {
      if (selector === "a.pager_link, .pagination a") {
        return opts.isPaginationLink === false ? null : link;
      }
      if (selector === "li.disabled") {
        return opts.disabledLi ? {} : null;
      }
      return null;
    },
  };
  return link as unknown as Element;
}

function makeMockNav(currentHref: string): NavigationTarget & {
  assigned: string[];
  reloaded: number;
} {
  const nav = {
    href: currentHref,
    assigned: [] as string[],
    reloaded: 0,
    assign(url: string) {
      nav.assigned.push(url);
    },
    reload() {
      nav.reloaded += 1;
    },
  };
  return nav;
}

function makeMockClickEvent(
  target: EventTarget | null,
  overrides: Partial<MouseEvent> = {}
) {
  const state = {
    defaultPrevented: false,
    propagationStopped: false,
    immediatePropagationStopped: false,
  };
  const event = {
    target,
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    get defaultPrevented() {
      return state.defaultPrevented;
    },
    preventDefault() {
      state.defaultPrevented = true;
    },
    stopPropagation() {
      state.propagationStopped = true;
    },
    stopImmediatePropagation() {
      state.immediatePropagationStopped = true;
    },
    ...overrides,
  } as unknown as MouseEvent;

  return { event, state };
}

describe("pagination full reload", () => {
  test("navigates via nav.assign and stops Guaraní AJAX handler when clicking another page", () => {
    const link = makeMockLink({
      href: "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/3",
    });
    const nav = makeMockNav(
      "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/2"
    );
    const { event, state } = makeMockClickEvent(link);

    const handled = handlePaginationClick(event, nav);

    expect(handled).toBe(true);
    expect(state.defaultPrevented).toBe(true);
    expect(state.propagationStopped).toBe(true);
    expect(state.immediatePropagationStopped).toBe(true);
    expect(nav.assigned).toEqual([
      "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/3",
    ]);
    expect(nav.reloaded).toBe(0);
  });

  test("calls nav.reload when clicking the active page link with trailing #", () => {
    const link = makeMockLink({
      href: "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/2#",
    });
    const nav = makeMockNav(
      "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/2"
    );
    const { event, state } = makeMockClickEvent(link);

    const handled = handlePaginationClick(event, nav);

    expect(handled).toBe(true);
    expect(state.defaultPrevented).toBe(true);
    expect(state.immediatePropagationStopped).toBe(true);
    expect(nav.reloaded).toBe(1);
    expect(nav.assigned).toEqual([]);
  });

  test("ignores disabled pagination links and non-pagination links", () => {
    const disabledLink = makeMockLink({
      href: "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/1",
      disabledLi: true,
    });
    const ariaDisabledLink = makeMockLink({
      href: "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/1",
      ariaDisabled: "true",
    });
    const normalLink = makeMockLink({
      href: "https://autogestion.guarani.unlp.edu.ar/otra_ruta",
      isPaginationLink: false,
    });

    expect(getPaginationHref(disabledLink)).toBeNull();
    expect(getPaginationHref(ariaDisabledLink)).toBeNull();
    expect(getPaginationHref(normalLink)).toBeNull();

    const nav = makeMockNav(
      "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/2"
    );
    const { event } = makeMockClickEvent(disabledLink);
    expect(handlePaginationClick(event, nav)).toBe(false);
    expect(nav.assigned).toEqual([]);
    expect(nav.reloaded).toBe(0);
  });

  test("ignores modifier clicks such as ctrl+click", () => {
    const link = makeMockLink({
      href: "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/3",
    });
    const nav = makeMockNav(
      "https://autogestion.guarani.unlp.edu.ar/cursada/edicion/abc/2"
    );
    const { event, state } = makeMockClickEvent(link, { ctrlKey: true });

    expect(handlePaginationClick(event, nav)).toBe(false);
    expect(state.defaultPrevented).toBe(false);
    expect(nav.assigned).toEqual([]);
  });
});
