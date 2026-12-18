export interface NavigationTarget {
  href: string;
  assign(url: string): void;
  reload(): void;
}

export function getPaginationHref(target: EventTarget | null): string | null {
  if (!target || typeof (target as Element).closest !== "function") {
    return null;
  }
  const link = (target as Element).closest("a.pager_link, .pagination a") as HTMLAnchorElement | null;
  if (!link) {
    return null;
  }
  if (link.closest("li.disabled") || link.getAttribute("aria-disabled") === "true") {
    return null;
  }
  const rawHref = link.getAttribute("href")?.trim();
  if (!rawHref || rawHref.toLowerCase().startsWith("javascript:")) {
    return null;
  }
  return link.href || rawHref;
}

function stripTrailingHash(url: string): string {
  return url.replace(/#$/, "");
}

function extractValidHref(link: HTMLAnchorElement | null, currentHref: string): string | null {
  if (!link) {
    return null;
  }
  if (link.closest("li.disabled") || link.getAttribute("aria-disabled") === "true") {
    return null;
  }
  const rawHref = link.getAttribute("href")?.trim();
  if (!rawHref || rawHref === "#" || rawHref.toLowerCase().startsWith("javascript:")) {
    return null;
  }
  const href = link.href || rawHref;
  const targetUrl = stripTrailingHash(href);
  const currentUrl = stripTrailingHash(currentHref);
  if (targetUrl === "" || targetUrl === currentUrl) {
    return null;
  }
  return targetUrl;
}

export function getNextPageUrl(
  doc: ParentNode = document,
  currentHref: string = typeof window !== "undefined" ? window.location.href : ""
): string | null {
  const nextLink = doc.querySelector(
    ".pagination li.pager_next:not(.disabled) a"
  ) as HTMLAnchorElement | null;
  const nextUrl = extractValidHref(nextLink, currentHref);
  if (nextUrl) {
    return nextUrl;
  }

  const activeItem = doc.querySelector(".pagination li.active");
  const sibling = activeItem?.nextElementSibling as HTMLElement | null;
  if (sibling && !sibling.classList.contains("disabled")) {
    const siblingLink = sibling.querySelector("a") as HTMLAnchorElement | null;
    return extractValidHref(siblingLink, currentHref);
  }
  return null;
}

export function handlePaginationClick(
  event: MouseEvent,
  nav: NavigationTarget = window.location
): boolean {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return false;
  }

  const href = getPaginationHref(event.target);
  if (!href) {
    return false;
  }

  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();

  const targetUrl = stripTrailingHash(href);
  const currentUrl = stripTrailingHash(nav.href);
  if (targetUrl === "" || targetUrl === currentUrl) {
    nav.reload();
  } else {
    nav.assign(targetUrl);
  }
  return true;
}

export function enablePaginationFullReload(doc: Document = document) {
  doc.addEventListener(
    "click",
    (event) => {
      handlePaginationClick(event as MouseEvent);
    },
    true
  );
}
