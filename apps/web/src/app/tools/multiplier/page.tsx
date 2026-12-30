import { MultiplierPage } from "@/features/multiplier/page";
import { generatePageMetadata, type SeoPageProps } from "@/lib/seo/server";

export async function generateMetadata(props: SeoPageProps) {
  return generatePageMetadata("/tools/multiplier/", props);
}

export default function Page() {
  return <MultiplierPage />;
}
