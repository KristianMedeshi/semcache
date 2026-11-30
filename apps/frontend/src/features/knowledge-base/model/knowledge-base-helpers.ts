import {
  type KnowledgeDocumentResponseDto,
  type UploadKnowledgeDocumentRequestDto,
  inferKnowledgeDocumentFormat,
} from '@semcache/shared-dtos';
import {
  KnowledgeDocumentFormat,
  KnowledgeDocumentStatus,
  QueryCategory,
} from '@semcache/shared-types';
import type { TFunction } from 'i18next';

export function getCategoryLabels(t: TFunction): Record<QueryCategory, string> {
  return {
    [QueryCategory.BILLING]: t('knowledgeBase.categories.billing'),
    [QueryCategory.TECHNICAL_SUPPORT]: t('knowledgeBase.categories.technical_support'),
    [QueryCategory.ACCOUNT_MANAGEMENT]: t('knowledgeBase.categories.account_management'),
    [QueryCategory.PRODUCT_INQUIRY]: t('knowledgeBase.categories.product_inquiry'),
    [QueryCategory.GENERAL]: t('knowledgeBase.categories.general'),
  };
}

export function getFormatLabels(t: TFunction): Record<KnowledgeDocumentFormat, string> {
  return {
    [KnowledgeDocumentFormat.TEXT]: t('knowledgeBase.formats.text'),
    [KnowledgeDocumentFormat.MARKDOWN]: t('knowledgeBase.formats.markdown'),
    [KnowledgeDocumentFormat.HTML]: t('knowledgeBase.formats.html'),
    [KnowledgeDocumentFormat.JSON]: t('knowledgeBase.formats.json'),
    [KnowledgeDocumentFormat.PDF]: t('knowledgeBase.formats.pdf'),
    [KnowledgeDocumentFormat.DOCX]: t('knowledgeBase.formats.docx'),
  };
}

export function getStatusLabels(t: TFunction): Record<KnowledgeDocumentStatus, string> {
  return {
    [KnowledgeDocumentStatus.PENDING]: t('knowledgeBase.statuses.pending'),
    [KnowledgeDocumentStatus.PROCESSING]: t('knowledgeBase.statuses.processing'),
    [KnowledgeDocumentStatus.READY]: t('knowledgeBase.statuses.ready'),
    [KnowledgeDocumentStatus.FAILED]: t('knowledgeBase.statuses.failed'),
  };
}

export function inferFormatFromFileName(fileName: string): KnowledgeDocumentFormat {
  return inferKnowledgeDocumentFormat(fileName);
}

export function deriveTitleFromFileName(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^/.]+$/, '');
  const normalized = withoutExt.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return normalized.length > 0 ? normalized : fileName;
}

export interface ParsedUploadFile {
  title: string;
  fileName: string;
  format: KnowledgeDocumentFormat;
  content: string;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

export async function readUploadedFile(file: File): Promise<ParsedUploadFile> {
  const format = inferFormatFromFileName(file.name);
  let content: string;

  if (format === KnowledgeDocumentFormat.PDF || format === KnowledgeDocumentFormat.DOCX) {
    const buffer = await file.arrayBuffer();
    content = arrayBufferToBase64(buffer);
  } else {
    content = await file.text();
  }

  return {
    title: deriveTitleFromFileName(file.name),
    fileName: file.name,
    format,
    content,
  };
}

export interface DocumentFilterState {
  searchQuery: string;
  category: QueryCategory | 'all';
  status: KnowledgeDocumentStatus | 'all';
}

export function filterKnowledgeDocuments(
  documents: KnowledgeDocumentResponseDto[],
  filters: DocumentFilterState,
): KnowledgeDocumentResponseDto[] {
  const q = filters.searchQuery.trim().toLowerCase();
  return documents.filter((doc) => {
    if (filters.category !== 'all' && doc.category !== filters.category) {
      return false;
    }
    if (filters.status !== 'all' && doc.status !== filters.status) {
      return false;
    }
    if (q.length === 0) {
      return true;
    }
    const haystack = [doc.title, doc.fileName ?? '', doc.errorMessage ?? '', doc.category]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function buildUploadPayloads(params: {
  mode: 'files' | 'manual';
  queuedFiles: ParsedUploadFile[];
  manualTitle: string;
  manualFileName: string;
  manualFormat: KnowledgeDocumentFormat;
  manualContent: string;
  category: QueryCategory;
  chunkSize: number;
  chunkOverlap: number;
  t: TFunction;
}): { payloads?: UploadKnowledgeDocumentRequestDto[]; error?: string } {
  const { t } = params;

  if (params.chunkOverlap >= params.chunkSize) {
    return { error: t('knowledgeBase.upload.validation.overlapSmallerThanSize') };
  }

  if (params.mode === 'files') {
    if (params.queuedFiles.length === 0) {
      return { error: t('knowledgeBase.upload.validation.selectAtLeastOneFile') };
    }
    return {
      payloads: params.queuedFiles.map((file) => ({
        title: file.title.trim() || file.fileName,
        fileName: file.fileName,
        format: file.format,
        category: params.category,
        content: file.content,
        chunkSize: params.chunkSize,
        chunkOverlap: params.chunkOverlap,
      })),
    };
  }

  if (params.manualTitle.trim().length === 0 || params.manualContent.trim().length === 0) {
    return { error: t('knowledgeBase.upload.validation.titleAndContentRequired') };
  }

  return {
    payloads: [
      {
        title: params.manualTitle.trim(),
        ...(params.manualFileName.trim() ? { fileName: params.manualFileName.trim() } : {}),
        format: params.manualFormat,
        category: params.category,
        content: params.manualContent,
        chunkSize: params.chunkSize,
        chunkOverlap: params.chunkOverlap,
      },
    ],
  };
}
