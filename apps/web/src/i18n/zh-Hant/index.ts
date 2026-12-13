/** Every dictionary module keyed by namespace (= source path), for the key-parity check and tooling.
 * App code never imports this: each file imports its own `@locale/<namespace>` so chunks stay small. */
import type { Dict } from "../en";
import m0 from "./app/(site)/[slug]/page";
import m1 from "./app/(site)/category/[slug]/page";
import m2 from "./app/(site)/links/[v]/page";
import m3 from "./app/(site)/page/[n]/page";
import m4 from "./app/(site)/photos/[album]/page";
import m5 from "./app/(site)/posts/[slug]/page";
import m6 from "./app/(site)/search/[v]/page";
import m7 from "./app/(site)/subscribe/[v]/page";
import m8 from "./app/(site)/tag/[slug]/page";
import m9 from "./app/(site)/works/[slug]/page";
import m10 from "./app/admin/account/page";
import m11 from "./app/admin/analytics/page";
import m12 from "./app/admin/audit/page";
import m13 from "./app/admin/backup/export/route";
import m14 from "./app/admin/backup/page";
import m15 from "./app/admin/backup/restore/route";
import m16 from "./app/admin/comments/page";
import m17 from "./app/admin/diagnostics/page";
import m18 from "./app/admin/layout";
import m19 from "./app/admin/links/page";
import m20 from "./app/admin/media/page";
import m21 from "./app/admin/page";
import m22 from "./app/admin/pages/[id]/page";
import m23 from "./app/admin/pages/new/page";
import m24 from "./app/admin/pages/page";
import m25 from "./app/admin/photos/[id]/page";
import m26 from "./app/admin/photos/page";
import m27 from "./app/admin/posts/[id]/page";
import m28 from "./app/admin/posts/page";
import m29 from "./app/admin/preview/[kind]/[id]/page";
import m30 from "./app/admin/security/page";
import m31 from "./app/admin/settings/page";
import m32 from "./app/admin/subscribers/export/route";
import m33 from "./app/admin/subscribers/page";
import m34 from "./app/admin/taxonomy/page";
import m35 from "./app/admin/trash/page";
import m36 from "./app/admin/users/page";
import m37 from "./app/admin/works/[id]/page";
import m38 from "./app/admin/works/page";
import m39 from "./app/api/comment/like/route";
import m40 from "./app/api/comment/route";
import m41 from "./app/api/me/route";
import m42 from "./app/api/pow/route";
import m43 from "./app/api/subscribe/route";
import m44 from "./app/api/subscribe/unsubscribe/route";
import m45 from "./app/auth/dev/route";
import m46 from "./app/feed/[kind]/[slug]/[format]/route";
import m47 from "./app/login/page";
import m48 from "./app/me/page";
import m49 from "./app/setup/page";
import m50 from "./common";
import m51 from "./components/admin/account-panel";
import m52 from "./components/admin/albums-manager";
import m53 from "./components/admin/analytics-chart";
import m54 from "./components/admin/analytics-settings";
import m55 from "./components/admin/backup-manager";
import m56 from "./components/admin/comments-manager";
import m57 from "./components/admin/content-editor";
import m58 from "./components/admin/diag-actions";
import m59 from "./components/admin/links-manager";
import m60 from "./components/admin/mdx-pane";
import m61 from "./components/admin/media-library";
import m62 from "./components/admin/media-picker";
import m63 from "./components/admin/nav";
import m64 from "./components/admin/page-builder";
import m65 from "./components/admin/page-builder-loader";
import m66 from "./components/admin/posts-bulk";
import m67 from "./components/admin/revalidate-button";
import m68 from "./components/admin/security-manager";
import m69 from "./components/admin/settings-form";
import m70 from "./components/admin/subscribers-manager";
import m71 from "./components/admin/taxonomy-manager";
import m72 from "./components/admin/trash-manager";
import m73 from "./components/admin/use-upload";
import m74 from "./components/admin/users-manager";
import m75 from "./components/admin/work-editor";
import m76 from "./components/blocks/view";
import m77 from "./components/comments/island";
import m78 from "./components/login-panel";
import m79 from "./components/mdx";
import m80 from "./components/notifications-list";
import m81 from "./components/photos/wall";
import m82 from "./components/rel-time";
import m83 from "./components/search/dialog";
import m84 from "./components/search/launcher";
import m85 from "./components/search/page-client";
import m86 from "./components/search/panel";
import m87 from "./components/setup-form";
import m88 from "./components/site";
import m89 from "./components/subscribe/form";
import m90 from "./components/works";
import m91 from "./lib/blocks/types";
import m92 from "./lib/client/image";
import m93 from "./lib/client/og";
import m94 from "./lib/client/pow";
import m95 from "./lib/mdx/compile";
import m96 from "./lib/mdx/registry";
import m97 from "./lib/rbac";
import m98 from "./lib/seo";
import m99 from "./server/actions/_util";
import m100 from "./server/actions/albums";
import m101 from "./server/actions/auth";
import m102 from "./server/actions/comments";
import m103 from "./server/actions/links";
import m104 from "./server/actions/media";
import m105 from "./server/actions/ops";
import m106 from "./server/actions/pages";
import m107 from "./server/actions/posts";
import m108 from "./server/actions/security";
import m109 from "./server/actions/settings";
import m110 from "./server/actions/subscribers";
import m111 from "./server/actions/taxonomy";
import m112 from "./server/actions/trash";
import m113 from "./server/actions/users";
import m114 from "./server/actions/works";
import m115 from "./server/analytics";
import m116 from "./server/audit";
import m117 from "./server/auth/session";
import m118 from "./server/backup";
import m119 from "./server/blocks";
import m120 from "./server/comments";
import m121 from "./server/content";
import m122 from "./server/diagnostics";
import m123 from "./server/github-sync";
import m124 from "./server/links";
import m125 from "./server/mail";
import m126 from "./server/outbound";
import m127 from "./server/pow";
import m128 from "./server/settings";
import m129 from "./server/storage/index";
import m130 from "./server/trash";

const dict: Dict = {
  "app/(site)/[slug]/page": m0,
  "app/(site)/category/[slug]/page": m1,
  "app/(site)/links/[v]/page": m2,
  "app/(site)/page/[n]/page": m3,
  "app/(site)/photos/[album]/page": m4,
  "app/(site)/posts/[slug]/page": m5,
  "app/(site)/search/[v]/page": m6,
  "app/(site)/subscribe/[v]/page": m7,
  "app/(site)/tag/[slug]/page": m8,
  "app/(site)/works/[slug]/page": m9,
  "app/admin/account/page": m10,
  "app/admin/analytics/page": m11,
  "app/admin/audit/page": m12,
  "app/admin/backup/export/route": m13,
  "app/admin/backup/page": m14,
  "app/admin/backup/restore/route": m15,
  "app/admin/comments/page": m16,
  "app/admin/diagnostics/page": m17,
  "app/admin/layout": m18,
  "app/admin/links/page": m19,
  "app/admin/media/page": m20,
  "app/admin/page": m21,
  "app/admin/pages/[id]/page": m22,
  "app/admin/pages/new/page": m23,
  "app/admin/pages/page": m24,
  "app/admin/photos/[id]/page": m25,
  "app/admin/photos/page": m26,
  "app/admin/posts/[id]/page": m27,
  "app/admin/posts/page": m28,
  "app/admin/preview/[kind]/[id]/page": m29,
  "app/admin/security/page": m30,
  "app/admin/settings/page": m31,
  "app/admin/subscribers/export/route": m32,
  "app/admin/subscribers/page": m33,
  "app/admin/taxonomy/page": m34,
  "app/admin/trash/page": m35,
  "app/admin/users/page": m36,
  "app/admin/works/[id]/page": m37,
  "app/admin/works/page": m38,
  "app/api/comment/like/route": m39,
  "app/api/comment/route": m40,
  "app/api/me/route": m41,
  "app/api/pow/route": m42,
  "app/api/subscribe/route": m43,
  "app/api/subscribe/unsubscribe/route": m44,
  "app/auth/dev/route": m45,
  "app/feed/[kind]/[slug]/[format]/route": m46,
  "app/login/page": m47,
  "app/me/page": m48,
  "app/setup/page": m49,
  "common": m50,
  "components/admin/account-panel": m51,
  "components/admin/albums-manager": m52,
  "components/admin/analytics-chart": m53,
  "components/admin/analytics-settings": m54,
  "components/admin/backup-manager": m55,
  "components/admin/comments-manager": m56,
  "components/admin/content-editor": m57,
  "components/admin/diag-actions": m58,
  "components/admin/links-manager": m59,
  "components/admin/mdx-pane": m60,
  "components/admin/media-library": m61,
  "components/admin/media-picker": m62,
  "components/admin/nav": m63,
  "components/admin/page-builder": m64,
  "components/admin/page-builder-loader": m65,
  "components/admin/posts-bulk": m66,
  "components/admin/revalidate-button": m67,
  "components/admin/security-manager": m68,
  "components/admin/settings-form": m69,
  "components/admin/subscribers-manager": m70,
  "components/admin/taxonomy-manager": m71,
  "components/admin/trash-manager": m72,
  "components/admin/use-upload": m73,
  "components/admin/users-manager": m74,
  "components/admin/work-editor": m75,
  "components/blocks/view": m76,
  "components/comments/island": m77,
  "components/login-panel": m78,
  "components/mdx": m79,
  "components/notifications-list": m80,
  "components/photos/wall": m81,
  "components/rel-time": m82,
  "components/search/dialog": m83,
  "components/search/launcher": m84,
  "components/search/page-client": m85,
  "components/search/panel": m86,
  "components/setup-form": m87,
  "components/site": m88,
  "components/subscribe/form": m89,
  "components/works": m90,
  "lib/blocks/types": m91,
  "lib/client/image": m92,
  "lib/client/og": m93,
  "lib/client/pow": m94,
  "lib/mdx/compile": m95,
  "lib/mdx/registry": m96,
  "lib/rbac": m97,
  "lib/seo": m98,
  "server/actions/_util": m99,
  "server/actions/albums": m100,
  "server/actions/auth": m101,
  "server/actions/comments": m102,
  "server/actions/links": m103,
  "server/actions/media": m104,
  "server/actions/ops": m105,
  "server/actions/pages": m106,
  "server/actions/posts": m107,
  "server/actions/security": m108,
  "server/actions/settings": m109,
  "server/actions/subscribers": m110,
  "server/actions/taxonomy": m111,
  "server/actions/trash": m112,
  "server/actions/users": m113,
  "server/actions/works": m114,
  "server/analytics": m115,
  "server/audit": m116,
  "server/auth/session": m117,
  "server/backup": m118,
  "server/blocks": m119,
  "server/comments": m120,
  "server/content": m121,
  "server/diagnostics": m122,
  "server/github-sync": m123,
  "server/links": m124,
  "server/mail": m125,
  "server/outbound": m126,
  "server/pow": m127,
  "server/settings": m128,
  "server/storage/index": m129,
  "server/trash": m130,
};
export default dict;
