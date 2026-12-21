/**
 * Shop side of the site: /sklep* (listing, product, checkout, order, payment return) and
 * /konto* (login, registration, account). Everything else is a company page (HA-3.11).
 */
export const SHOP_PATH_PATTERN = '^/(sklep|konto)(/|$)';

export const isShopPath = (pathname: string) => new RegExp(SHOP_PATH_PATTERN).test(pathname);
