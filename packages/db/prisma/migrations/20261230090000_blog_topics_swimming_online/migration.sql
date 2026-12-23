-- موضوعان جديدان للمدونة (القرار 150): السباحة والتدريب أونلاين. توسيع للقائمة المسموحة وحدها: كل صف
-- قائم يبقى صحيحًا، ولا بيانات تتغير.
ALTER TABLE "blog_articles"
  DROP CONSTRAINT "blog_articles_topic_known",
  ADD CONSTRAINT "blog_articles_topic_known" CHECK ("topic" IN ('choosing', 'training', 'swimming', 'recovery', 'nutrition', 'online'));

ALTER TABLE "blog_article_versions"
  DROP CONSTRAINT "blog_article_versions_topic_known",
  ADD CONSTRAINT "blog_article_versions_topic_known" CHECK ("topic" IN ('choosing', 'training', 'swimming', 'recovery', 'nutrition', 'online'));
