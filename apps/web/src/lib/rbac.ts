/** Role-based access control. The permission map is code (versioned with the app),
 *  roles are stored per user in `users.role`. */
import tx from "@locale/lib/rbac";
export const ROLES = ["admin", "editor", "author", "contributor", "guest"] as const;
/** Roles that may enter the admin. `guest` = registered commenter (GitHub), no admin access. */
export const STAFF_ROLES = ["admin", "editor", "author", "contributor"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "post.create",
  "post.edit.own",
  "post.edit.any",
  "post.publish.own",
  "post.publish.any",
  "post.delete.own",
  "post.delete.any",
  "page.manage",
  "taxonomy.manage",
  "media.upload",
  "media.manage.any",
  "users.manage",
  "settings.manage",
  "site.revalidate",
  "comments.moderate",
  "security.manage",
  // Phase 3
  "links.manage",
  "works.manage",
  "photos.manage",
  "audit.view",
  "subscribers.manage",
  // Phase 4
  "analytics.view",
  "diagnostics.view",
  "backup.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  admin: PERMISSIONS,
  editor: [
    "post.create", "post.edit.own", "post.edit.any", "post.publish.own", "post.publish.any",
    "post.delete.own", "post.delete.any", "page.manage", "taxonomy.manage", "media.upload",
    "media.manage.any", "site.revalidate", "comments.moderate", "links.manage", "works.manage", "photos.manage",
    "analytics.view",
  ],
  author: ["post.create", "post.edit.own", "post.publish.own", "post.delete.own", "media.upload"],
  contributor: ["post.create", "post.edit.own"],
  guest: [],
};

/** Labels for the permission matrix (使用者與權限). */
export const PERMISSION_LABELS: Record<Permission, string> = {
  "post.create": tx.createPosts,
  "post.edit.own": tx.editOwnPosts,
  "post.edit.any": tx.editAllPosts,
  "post.publish.own": tx.publishOwnPosts,
  "post.publish.any": tx.publishAllPosts,
  "post.delete.own": tx.deleteOwnPosts,
  "post.delete.any": tx.deleteAllPosts,
  "page.manage": tx.pagesBlockPages,
  "taxonomy.manage": tx.categoriesTags,
  "media.upload": tx.uploadMedia,
  "media.manage.any": tx.manageAllMedia,
  "users.manage": tx.usersRoles,
  "settings.manage": tx.siteSettings,
  "site.revalidate": tx.regeneratePurgeCache,
  "comments.moderate": tx.moderateComments,
  "security.manage": tx.securityBans,
  "links.manage": tx.links,
  "works.manage": tx.works,
  "photos.manage": tx.albums,
  "audit.view": tx.auditLog,
  "subscribers.manage": tx.subscribers,
  "analytics.view": tx.analytics,
  "diagnostics.view": tx.diagnostics,
  "backup.manage": tx.backupRestore,
};

export const ROLE_RANK: Record<Role, number> = { guest: 0, contributor: 1, author: 2, editor: 3, admin: 4 };

export function can(role: Role | null | undefined, perm: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(perm) ?? false;
}

/** Ownership-aware check: `.any` wins, otherwise `.own` + ownership. */
export function canOn(
  user: { id: string; role: Role } | null | undefined,
  action: "edit" | "publish" | "delete",
  ownerId: string | null | undefined,
): boolean {
  if (!user) return false;
  if (can(user.role, `post.${action}.any` as Permission)) return true;
  return can(user.role, `post.${action}.own` as Permission) && ownerId === user.id;
}

export function atLeast(role: Role | null | undefined, min: Role) {
  return !!role && ROLE_RANK[role] >= ROLE_RANK[min];
}

export function isStaff(role: Role | null | undefined) {
  return !!role && role !== "guest";
}

/** Who may see / restore / purge a recycle-bin item: the permission that could delete it. */
export function trashPermFor(type: string): Permission {
  switch (type) {
    case "post":
      return "post.delete.any";
    case "page":
      return "page.manage";
    case "media":
      return "media.manage.any";
    case "category":
    case "tag":
      return "taxonomy.manage";
    case "comment":
      return "comments.moderate";
    case "link":
      return "links.manage";
    case "work":
      return "works.manage";
    case "album":
      return "photos.manage";
    case "subscriber":
      return "subscribers.manage";
    default:
      return "settings.manage";
  }
}
