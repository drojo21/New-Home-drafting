import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { GoogleGenAI } from '@google/genai';
import sharp from 'sharp';
import { z } from 'zod';
import { UserError } from './http.mts';
import type { Brand, Channel, Post } from './types.mts';

const TEXT_MODEL = () => process.env.STUDIO_TEXT_MODEL || 'claude-opus-5-6';
const IMAGE_MODEL = () => process.env.STUDIO_IMAGE_MODEL || 'gemini-3.1-flash-image';

export const aiReady = () => ({ writing: !!process.env.ANTHROPIC_API_KEY, images: !!process.env.GEMINI_API_KEY });

const RULES = `You write marketing content for small local businesses. The owner reviews everything before it is posted.

Accuracy matters most, because it is published under the business's name:
- Use only facts given in the brief. Never invent prices, statistics, years in business, licences, awards, guarantees, customer names, testimonials, or completed projects.
- Where a specific detail would help and you don't have it, write around it. Never leave placeholders such as [phone].
- For legal, permit, code or safety topics, stay general and tell readers to check with their local authority.

Style: sound like a knowledgeable local owner talking to a neighbour. Concrete, plain, specific. No hype words, no "In today's world", no "Are you ready to", no strings of emoji (one at most, and only where it helps).`;

function brief(b: Brand) {
  return [
    `Business: ${b.name}`,
    `What they do: ${b.about}`,
    b.location && `Where: ${b.location}`,
    b.audience && `Customers: ${b.audience}`,
    b.voice && `Tone of voice: ${b.voice}`,
    b.facts && `Facts you may use:\n${b.facts}`,
    b.callToAction && `What readers should do next: ${b.callToAction}`,
    b.website && `Website: ${b.website}`,
    `Write in ${b.language === 'es' ? 'Spanish (Latin American, natural for the US Southwest)' : 'English'}.`,
  ].filter(Boolean).join('\n');
}

async function ask<T extends z.ZodType>(schema: T, prompt: string, effort: 'low' | 'medium'): Promise<z.infer<T>> {
  if (!aiReady().writing) throw new UserError('AI writing is not switched on yet. See the setup steps on the Brands page.', 503);
  const client = new Anthropic();
  try {
    const res = await client.messages.parse({
      model: TEXT_MODEL(),
      max_tokens: 16000,
      system: RULES,
      output_config: { effort, format: zodOutputFormat(schema) },
      messages: [{ role: 'user', content: prompt }],
    });
    if (res.stop_reason === 'refusal') throw new UserError('The AI declined to write about that topic. Try wording it differently.');
    if (res.stop_reason !== 'end_turn' || !res.parsed_output) throw new UserError('The AI reply was incomplete. Please try again.', 502);
    return res.parsed_output as z.infer<T>;
  } catch (e) {
    if (e instanceof UserError) throw e;
    console.error('writing failed', e);
    if (e instanceof Anthropic.RateLimitError) throw new UserError('The AI is busy or your Netlify credits are used up. Wait a minute, then check your Netlify usage.', 503);
    if (e instanceof Anthropic.AuthenticationError) throw new UserError('AI writing is not switched on for this site yet. See the setup steps on the Brands page.', 503);
    throw new UserError('The AI could not finish writing. Please try again.', 502);
  }
}

export async function ideas(brand: Brand, recent: string[], hint: string) {
  const schema = z.object({ ideas: z.array(z.object({ topic: z.string(), why: z.string() })) });
  const out = await ask(schema, `${brief(brand)}

Suggest 7 post topics for the coming week. Mix useful advice, common customer questions, behind-the-scenes, and one direct offer to get in touch. Each must be specific to this business and place.
${hint ? `The owner wants to focus on: ${hint}\n` : ''}${recent.length ? `Already covered, so avoid repeating:\n- ${recent.join('\n- ')}\n` : ''}
"topic" is one sentence the owner can approve at a glance. "why" is under 12 words on why it is worth posting.`, 'low');
  return out.ideas.slice(0, 7);
}

const LIMITS: Record<Exclude<Channel, 'website'>, string> = {
  facebook: 'Conversational, 40-90 words. At most 2 hashtags.',
  instagram: 'First line must hook on its own. 40-100 words, then 5-8 specific hashtags on the last line.',
  tiktok: 'Under 40 words plus 3-5 hashtags.',
  youtube: 'Description for a YouTube Short: 2-3 sentences plus 3 hashtags.',
  linkedin: 'Professional but plain, 80-150 words in short paragraphs. At most 3 hashtags.',
  googlebusiness: 'Under 100 words. No hashtags, and no phone numbers (Google rejects them).',
};

export async function write(brand: Brand, post: Post) {
  const social = post.channels.filter((c): c is Exclude<Channel, 'website'> => c !== 'website');
  const site = post.channels.includes('website');
  const shape: Record<string, z.ZodType> = { title: z.string().describe('Short internal name for this post, under 60 characters') };
  if (social.length) shape.captions = z.object(Object.fromEntries(social.map((c) => [c, z.string().describe(LIMITS[c])])));
  if (post.wants.image || site) shape.imagePrompt = z.string();
  if (post.wants.video) {
    shape.videoTitle = z.string().describe('Video title, under 70 characters');
    shape.scenes = z.array(z.object({ text: z.string().describe('On-screen words, 4-10 words'), imagePrompt: z.string() })).describe('Exactly 4 scenes');
  }
  if (site) shape.article = z.object({
    title: z.string().describe('What someone would type into Google, under 65 characters'),
    summary: z.string().describe('Search result description, 120-155 characters'),
    body: z.string().describe('600-900 words of Markdown using only ##, paragraphs, "- " lists, **bold** and [links](https://...). Do not repeat the title. End with the next step for the reader.'),
  });

  return (await ask(z.object(shape), `${brief(brand)}

Topic for this post: ${post.topic}

Write each requested piece for its own channel; don't paste the same text everywhere.
${post.wants.video ? 'The video is a silent 12-second vertical slideshow. Scene 1 must stop someone scrolling, scenes 2-3 deliver the point, scene 4 is the next step.\n' : ''}${post.wants.image || post.wants.video || site ? 'Image prompts are in English and describe one realistic, natural-light photograph: subject, setting, camera angle. The setting must suit the business location. No text, logos, signage, legible documents or recognisable people. Never depict it as a finished project by this business.' : ''}`, 'medium')) as {
    title: string;
    captions?: Post['captions'];
    imagePrompt?: string;
    videoTitle?: string;
    scenes?: { text: string; imagePrompt: string }[];
    article?: { title: string; summary: string; body: string };
  };
}

export async function makeImage(prompt: string, shape: 'post' | 'video'): Promise<Buffer> {
  if (!aiReady().images) throw new UserError('AI images are not switched on yet. You can add your own photo instead.', 503);
  const [width, height, aspectRatio] = shape === 'post' ? [1080, 1350, '4:5'] : [1080, 1920, '9:16'];
  let data: string | undefined;
  try {
    const res = await new GoogleGenAI({}).models.generateContent({
      model: IMAGE_MODEL(),
      contents: `${prompt}\n\nPhotorealistic. No text, letters, logos or watermarks.`,
      config: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio } },
    });
    data = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
  } catch (e) {
    console.error('image failed', e);
    throw new UserError('The AI could not make that image. Try again, or add your own photo.', 502);
  }
  if (!data) throw new UserError('The AI declined that image. Change the description, or add your own photo.', 502);
  return sharp(Buffer.from(data, 'base64')).resize(width, height, { fit: 'cover' }).jpeg({ quality: 88 }).toBuffer();
}
