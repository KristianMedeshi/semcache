import type { TFunction } from 'i18next';
import {
  Smartphone,
  CreditCard,
  Wifi,
  Globe,
  FileText,
  Headphones,
  type LucideIcon,
} from 'lucide-react';

export type TelecomSuggestionId =
  | 'plans'
  | 'billing'
  | 'technical'
  | 'roaming'
  | 'contracts'
  | 'network';

export interface TelecomSuggestion {
  id: TelecomSuggestionId;
  category: string;
  prompt: string;
  subtitle: string;
  icon: LucideIcon;
}

export function getTelecomSuggestions(t: TFunction): TelecomSuggestion[] {
  return [
    {
      id: 'plans',
      icon: Smartphone,
      category: t('chat.suggestions.plans.category'),
      prompt: t('chat.suggestions.plans.prompt'),
      subtitle: t('chat.suggestions.plans.subtitle'),
    },
    {
      id: 'billing',
      icon: CreditCard,
      category: t('chat.suggestions.billing.category'),
      prompt: t('chat.suggestions.billing.prompt'),
      subtitle: t('chat.suggestions.billing.subtitle'),
    },
    {
      id: 'technical',
      icon: Headphones,
      category: t('chat.suggestions.technical.category'),
      prompt: t('chat.suggestions.technical.prompt'),
      subtitle: t('chat.suggestions.technical.subtitle'),
    },
    {
      id: 'roaming',
      icon: Globe,
      category: t('chat.suggestions.roaming.category'),
      prompt: t('chat.suggestions.roaming.prompt'),
      subtitle: t('chat.suggestions.roaming.subtitle'),
    },
    {
      id: 'contracts',
      icon: FileText,
      category: t('chat.suggestions.contracts.category'),
      prompt: t('chat.suggestions.contracts.prompt'),
      subtitle: t('chat.suggestions.contracts.subtitle'),
    },
    {
      id: 'network',
      icon: Wifi,
      category: t('chat.suggestions.network.category'),
      prompt: t('chat.suggestions.network.prompt'),
      subtitle: t('chat.suggestions.network.subtitle'),
    },
  ];
}
