import { el, label } from '../hud/dom.ts';
import { INVITE_JOIN, inviteBannerText } from './invite-join.ts';
import bannerCss from './invite-banner.css?inline';

export function mountTitleInviteBanner(titleRoot: HTMLElement, inviter: string | null): HTMLDivElement | null {
  if (inviter === null) return null;
  if (document.getElementById(INVITE_JOIN.styleId) === null) {
    const style: HTMLStyleElement = el('style', '', document.head);
    style.id = INVITE_JOIN.styleId;
    style.textContent = bannerCss;
  }
  const banner: HTMLDivElement = label(INVITE_JOIN.bannerClass, inviteBannerText(inviter), titleRoot);
  banner.setAttribute('role', 'status');
  return banner;
}
