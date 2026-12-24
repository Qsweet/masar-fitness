import { personPath, planPath, ROUTES } from "@/config/routes";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Crumb } from "./blog/crumbs";

/**
 * مسارات التنقل للصفحات الداخلية غير المقالات (مسار المقال في `blog/crumbs.ts`): الرئيسية ثم الصفحة،
 * والباقة تحت الاشتراكات. الأسماء من القاموس المحلول نفسه الذي ترسم به الترويسة والتذييل، فاسم الصفحة
 * في BreadcrumbList هو اسمها في التنقل الظاهر.
 */
function under(dictionary: Dictionary, ...rest: readonly Crumb[]): Crumb[] {
  return [{ name: dictionary.nav.home, path: ROUTES.home }, ...rest];
}

export function membershipsCrumbs(dictionary: Dictionary): Crumb[] {
  return under(dictionary, { name: dictionary.nav.memberships, path: ROUTES.memberships });
}

export function planCrumbs(dictionary: Dictionary, name: string, slug: string): Crumb[] {
  return [...membershipsCrumbs(dictionary), { name, path: planPath(slug) }];
}

export function toolCrumbs(dictionary: Dictionary): Crumb[] {
  return under(dictionary, { name: dictionary.tools.footerLink, path: ROUTES.costPerVisit });
}

export function trialCrumbs(dictionary: Dictionary, name: string): Crumb[] {
  return under(dictionary, { name, path: ROUTES.trial });
}

export function blogCrumbs(dictionary: Dictionary): Crumb[] {
  return under(dictionary, { name: dictionary.blog.title, path: ROUTES.blog });
}

export function privacyCrumbs(dictionary: Dictionary): Crumb[] {
  return under(dictionary, { name: dictionary.privacy.title, path: ROUTES.privacy });
}

/** صفحة شخص (القرار 123): تحت الرئيسية باسمه. */
export function personCrumbs(dictionary: Dictionary, name: string, slug: string): Crumb[] {
  return under(dictionary, { name, path: personPath(slug) });
}

/** صفحة محتوى مباشرة تحت الرئيسية (الموقع، برنامج، صفحة قانونية): اسمها عنوانها الظاهر. */
export function pageCrumbs(dictionary: Dictionary, name: string, path: string): Crumb[] {
  return under(dictionary, { name, path });
}
