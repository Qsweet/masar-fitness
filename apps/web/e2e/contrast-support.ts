import type { Locator, Page } from "@playwright/test";
import sharp from "sharp";

/** قياس تباين نص فوق صورة أو فيديو (لا يقيسه axe): لون النص مقابل البكسلات المرسومة خلفه فعلًا. */
type Rgb = readonly [number, number, number];

/** أسوأ بكسل بعد استبعاد 1%: حافة أيقونة أو ضجيج صورة لا يقرر النتيجة. */
const WORST_SHARE = 0.01;

/** معاملات الإضاءة النسبية ونسبة التباين كما في تعريف WCAG 2.2. */
const CHANNEL_MAX = 255;
const LINEAR_LIMIT = 0.03928;
const LINEAR_SLOPE = 12.92;
const GAMMA = { offset: 0.055, scale: 1.055, power: 2.4 } as const;
const WEIGHTS = { red: 0.2126, green: 0.7152, blue: 0.0722 } as const;
const FLARE = 0.05;
const RGB_CHANNELS = 3;

function linear(channel: number): number {
  const value = channel / CHANNEL_MAX;
  return value <= LINEAR_LIMIT
    ? value / LINEAR_SLOPE
    : ((value + GAMMA.offset) / GAMMA.scale) ** GAMMA.power;
}

function luminance([red, green, blue]: Rgb): number {
  return WEIGHTS.red * linear(red) + WEIGHTS.green * linear(green) + WEIGHTS.blue * linear(blue);
}

function ratio(first: Rgb, second: Rgb): number {
  const [a, b] = [luminance(first), luminance(second)];
  return (Math.max(a, b) + FLARE) / (Math.min(a, b) + FLARE);
}

async function textColor(target: Locator): Promise<Rgb> {
  const color = await target.evaluate((node) => getComputedStyle(node).color);
  const [red = 0, green = 0, blue = 0] = (color.match(/[\d.]+/g) ?? []).map(Number);
  return [red, green, blue];
}

/**
 * أدنى تباين لنص العنصر مع خلفيته كما رُسمت: يُخفى النص لحظة ليُصوَّر ما خلفه وحده.
 * `skip` حصة أسوأ البكسلات المستبعدة.
 */
export async function paintedContrast(
  page: Page,
  target: Locator,
  skip: number = WORST_SHARE,
): Promise<number> {
  const color = await textColor(target);
  const box = await target.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const { x, y, width, height } = range.getBoundingClientRect();
    return { x, y, width, height };
  });
  await target.evaluate((node: HTMLElement) => {
    node.style.setProperty("transition", "none");
    node.style.setProperty("color", "transparent", "important");
  });
  const picture = await page.screenshot({ clip: box });
  await target.evaluate((node: HTMLElement) => {
    node.style.removeProperty("color");
    node.style.removeProperty("transition");
  });
  const pixels = await sharp(picture).removeAlpha().raw().toBuffer();
  const ratios: number[] = [];
  for (let at = 0; at < pixels.length; at += RGB_CHANNELS) {
    ratios.push(ratio(color, [pixels[at] ?? 0, pixels[at + 1] ?? 0, pixels[at + 2] ?? 0]));
  }
  ratios.sort((a, b) => a - b);
  return ratios[Math.floor(ratios.length * skip)] ?? 0;
}
