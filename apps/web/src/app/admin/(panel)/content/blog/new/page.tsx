import type { Metadata } from "next";
import { CreateArticleForm } from "@/components/admin/blog/create-form";
import { PageHeader } from "@/components/admin/ui/kit";
import { ADMIN_ROUTES } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { createBlogArticleAction } from "@/server/admin/actions/blog";
import { requireStaff } from "@/server/admin/guard";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().blog.create.title };
}

/** مقال جديد مسودةً (القرار 121) لمن يملك `blog.write`. */
export default async function NewBlogArticlePage() {
  await requireStaff("blog.write");
  const dictionary = getAdminDictionary();
  const text = dictionary.blog;
  return (
    <>
      <PageHeader
        title={text.create.title}
        description={text.create.lead}
        back={{ href: ADMIN_ROUTES.blog, label: text.title }}
      />
      <CreateArticleForm action={createBlogArticleAction} dictionary={dictionary} />
    </>
  );
}
