/** أسماء حقول نموذج الشخص (القرار 123): يستوردها النموذج في المتصفح. */
export const PERSON_FIELDS = {
  id: "id",
  lockToken: "lockToken",
  slug: "slug",
  nameAr: "nameAr",
  nameEn: "nameEn",
  roleAr: "roleAr",
  roleEn: "roleEn",
  credentialsAr: "credentialsAr",
  credentialsEn: "credentialsEn",
  bioAr: "bioAr",
  bioEn: "bioEn",
  photoId: "photoId",
  staffUserId: "staffUserId",
  canAuthor: "canAuthor",
  canReview: "canReview",
  active: "active",
  consent: "consent",
} as const;

/** قيمة مربع الاختيار المحدد. */
export const CHECKED = "on";
