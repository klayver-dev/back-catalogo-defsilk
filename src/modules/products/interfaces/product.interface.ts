import type { VideoType } from '../../../../generated/prisma/client.ts';

/** Formato devolvido pela API (contrato com o frontend). */
export type ProductDTO = {
  id: string;
  name: string;
  categoryId: string;
  category: { id: string; name: string };
  dimension: string;
  leadTime: string;
  description: string;
  active: boolean;
  images: { id: string; url: string }[];
  video: { type: 'url'; url: string } | { type: 'file'; url: string; name: string | null } | null;
  tiers: { id: string; quantity: number; price: number }[];
  groups: { id: string; name: string; options: { id: string; label: string; extraPrice: number }[] }[];
  createdAt: string;
  updatedAt: string;
};

export type NewImageRecord = {
  url: string;
  pathname: string;
  contentType: string;
  size: number;
};

/** Lista final e ordenada de imagens: mantém existentes pelo id ou cria novas. */
export type ImagePlanItem = { kind: 'existing'; id: string } | ({ kind: 'new' } & NewImageRecord);

export type VideoRecord =
  | { type: Extract<VideoType, 'URL'>; url: string }
  | { type: Extract<VideoType, 'FILE'>; url: string; pathname: string; name: string | null };

export type ProductWriteData = {
  name: string;
  categoryId: string;
  dimension: string;
  leadTime: string;
  description: string;
  active: boolean;
  tiers: { quantity: number; price: number }[];
  groups: { name: string; options: { label: string; extraPrice: number }[] }[];
  images: ImagePlanItem[];
  video: VideoRecord | null;
};

/** Dados de mídia já persistidos, usados para decidir o que remover do storage. */
export type ProductMediaSnapshot = {
  id: string;
  images: { id: string; pathname: string }[];
  videoType: VideoType | null;
  videoUrl: string | null;
  videoPathname: string | null;
  videoName: string | null;
};
