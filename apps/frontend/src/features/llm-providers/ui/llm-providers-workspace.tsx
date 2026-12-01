import { Link } from '@tanstack/react-router';
import type {
  LlmModelResponseDto,
  LlmProviderResponseDto,
  UserResponseDto,
} from '@semcache/shared-dtos';
import {
  ArrowLeft,
  BookOpen,
  Cpu,
  Loader2,
  Plus,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useLlmProvidersQuery,
  useLlmRoutingConfigQuery,
} from '@/features/llm-providers/model/use-llm-providers';
import { LlmApiKeyDialog } from '@/features/llm-providers/ui/llm-api-key-dialog';
import { LlmModelDialog } from '@/features/llm-providers/ui/llm-model-dialog';
import { LlmProviderCard } from '@/features/llm-providers/ui/llm-provider-card';
import { LlmProviderDialog } from '@/features/llm-providers/ui/llm-provider-dialog';
import { LlmRoutingConfigCard } from '@/features/llm-providers/ui/llm-routing-config-card';
import { resolveLanguage } from '@/i18n';
import { Badge } from '@/shared/ui/badge';
import { BrandLogo } from '@/shared/ui/brand-logo';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { CardContent } from '@/shared/ui/card-content';
import { AppHeader } from '@/widgets/app-header/ui/app-header';

export interface LlmProvidersWorkspaceProps {
  user: UserResponseDto;
}

export function LlmProvidersWorkspace({ user }: LlmProvidersWorkspaceProps) {
  const { t, i18n } = useTranslation();
  const lang = resolveLanguage(i18n.resolvedLanguage ?? i18n.language);

  const providersQuery = useLlmProvidersQuery();
  const routingQuery = useLlmRoutingConfigQuery();

  const [providerDialogOpen, setProviderDialogOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<LlmProviderResponseDto | null>(null);
  const [apiKeyDialogProvider, setApiKeyDialogProvider] = useState<LlmProviderResponseDto | null>(
    null,
  );
  const [modelDialogState, setModelDialogState] = useState<{
    open: boolean;
    provider: LlmProviderResponseDto | null;
    model: LlmModelResponseDto | null;
  }>({ open: false, provider: null, model: null });

  const isRefreshing = providersQuery.isFetching || routingQuery.isFetching;
  const providers = providersQuery.data ?? [];

  const handleRefreshAll = () => {
    void providersQuery.refetch();
    void routingQuery.refetch();
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <AppHeader containerClassName="mx-auto max-w-7xl px-4 sm:px-6">
        <AppHeader.Left>
          <AppHeader.Brand to="/">
            <BrandLogo compact className="sm:hidden" />
            <BrandLogo subtitle={t('common.operatorDashboard')} className="hidden sm:flex" />
          </AppHeader.Brand>
          <AppHeader.Divider />
          <AppHeader.Title
            title={t('llmProviders.pageTitle')}
            badge={
              <Badge variant="teal" className="hidden sm:inline-flex">
                <Cpu className="size-3" />
                {t('admin.adminBadge')}
              </Badge>
            }
            subtitle={t('common.signedInAs', { email: user.email })}
          />
        </AppHeader.Left>
      </AppHeader>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/$lang" params={{ lang }}>
                <ArrowLeft className="size-4" />
                <span>{t('common.supportChat')}</span>
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/$lang/admin" params={{ lang }}>
                <SlidersHorizontal className="size-4 text-primary" />
                <span>{t('common.adminPanel')}</span>
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/$lang/knowledge-base" params={{ lang }}>
                <BookOpen className="size-4 text-primary" />
                <span>{t('common.knowledgeBase')}</span>
              </Link>
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRefreshAll}
              disabled={isRefreshing}
            >
              <RefreshCw className={`size-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{t('common.refresh')}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingProvider(null);
                setProviderDialogOpen(true);
              }}
            >
              <Plus className="size-4" />
              <span>{t('llmProviders.addProvider')}</span>
            </Button>
          </div>
        </div>

        <LlmRoutingConfigCard
          providers={providers}
          routingConfig={routingQuery.data}
          isPending={providersQuery.isPending || routingQuery.isPending}
        />

        {providersQuery.isPending ? (
          <Card>
            <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              <span>{t('llmProviders.pageSubtitle')}</span>
            </CardContent>
          </Card>
        ) : providersQuery.isError ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="text-sm text-destructive">{t('llmProviders.loadError')}</p>
              <Button type="button" variant="outline" size="sm" onClick={handleRefreshAll}>
                {t('common.retry')}
              </Button>
            </CardContent>
          </Card>
        ) : providers.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <Cpu className="size-8 text-muted-foreground" />
              <div className="space-y-1">
                <p className="text-sm font-medium">{t('llmProviders.emptyTitle')}</p>
                <p className="text-xs text-muted-foreground">
                  {t('llmProviders.emptyDescription')}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setEditingProvider(null);
                  setProviderDialogOpen(true);
                }}
              >
                <Plus className="size-4" />
                <span>{t('llmProviders.addProvider')}</span>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {providers.map((provider) => (
              <LlmProviderCard
                key={provider.id}
                provider={provider}
                routingConfig={routingQuery.data}
                onEditProvider={(target) => {
                  setEditingProvider(target);
                  setProviderDialogOpen(true);
                }}
                onReplaceApiKey={(target) => setApiKeyDialogProvider(target)}
                onAddModel={(target) =>
                  setModelDialogState({ open: true, provider: target, model: null })
                }
                onEditModel={(target, model) =>
                  setModelDialogState({ open: true, provider: target, model })
                }
              />
            ))}
          </div>
        )}
      </main>

      <LlmProviderDialog
        open={providerDialogOpen}
        onOpenChange={setProviderDialogOpen}
        provider={editingProvider}
      />

      <LlmApiKeyDialog
        open={Boolean(apiKeyDialogProvider)}
        onOpenChange={(open) => {
          if (!open) {
            setApiKeyDialogProvider(null);
          }
        }}
        provider={apiKeyDialogProvider}
      />

      <LlmModelDialog
        open={modelDialogState.open}
        onOpenChange={(open) =>
          setModelDialogState((prev) => ({
            ...prev,
            open,
            ...(open ? {} : { model: null }),
          }))
        }
        provider={modelDialogState.provider}
        model={modelDialogState.model}
      />
    </div>
  );
}
