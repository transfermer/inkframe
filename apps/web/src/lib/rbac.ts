/** Role-based access control. The permission map is code (versioned with the app),
 *  roles are stored per user in `users.role`. */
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
  "post.create": "新增文章",
  "post.edit.own": "編輯自己的文章",
  "post.edit.any": "編輯所有文章",
  "post.publish.own": "發布自己的文章",
  "post.publish.any": "發布所有文章",
  "post.delete.own": "刪除自己的文章",
  "post.delete.any": "刪除所有文章",
  "page.manage": "頁面與區塊頁",
  "taxonomy.manage": "分類與標籤",
  "media.upload": "上傳媒體",
  "media.manage.any": "管理所有媒體",
  "users.manage": "使用者與角色",
  "settings.manage": "網站設定",
  "site.revalidate": "重新生成 / 清除快取",
  "comments.moderate": "審核評論",
  "security.manage": "安全與封鎖",
  "links.manage": "友鏈",
  "works.manage": "作品",
  "photos.manage": "相簿",
  "audit.view": "稽核日誌",
  "subscribers.manage": "訂閱者",
  "analytics.view": "統計分析",
  "diagnostics.view": "系統診斷",
  "backup.manage": "備份與還原",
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
