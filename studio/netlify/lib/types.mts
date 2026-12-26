export const CHANNELS = ['facebook', 'instagram', 'tiktok', 'youtube', 'linkedin', 'googlebusiness', 'website'] as const;
export type Channel = (typeof CHANNELS)[number];
export type SocialChannel = Exclude<Channel, 'website'>;

export interface Brand {
  id: string;
  slug: string;
  name: string;
  about: string;
  location: string;
  audience: string;
  voice: string;
  facts: string;
  callToAction: string;
  website: string;
  color: string;
  language: 'en' | 'es';
  /** True once the brand's own site forwards /blog to this app. */
  blogOnSite: boolean;
  zernioProfileId?: string;
  createdAt: string;
}

export interface MediaRef { id: string; ai: boolean }
export interface Scene { text: string; imagePrompt: string; media: MediaRef | null }
export interface Article { title: string; slug: string; summary: string; body: string }
export interface Leg { channel: Channel; status: string; url?: string; error?: string }

export type PostStatus =
  | 'writing' | 'error' | 'draft'
  | 'scheduled' | 'publishing' | 'published' | 'partial' | 'failed';

export interface Post {
  id: string;
  brandId: string;
  topic: string;
  channels: Channel[];
  wants: { image: boolean; video: boolean };
  status: PostStatus;
  error?: string;
  progress?: string;
  title: string;
  captions: Partial<Record<SocialChannel, string>>;
  videoTitle: string;
  imagePrompt: string;
  image: MediaRef | null;
  scenes: Scene[];
  video: MediaRef | null;
  article: Article | null;
  /** When the article is (or will be) live on the website. */
  articleAt?: string;
  scheduledFor?: string;
  zernioPostId?: string;
  attempt: number;
  legs: Leg[];
  notes: string[];
  createdAt: string;
  updatedAt: string;
}
