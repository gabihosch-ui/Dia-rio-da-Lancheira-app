import { isSupabaseConfigured } from '@/lib/supabase';

import { demoServices } from './demo';
import { demoCommunity, demoNotificationsService } from './demo-community';
import { supabaseCommunity, supabaseNotifications } from './supabase-community';
import { supabaseRecipes } from './supabase-recipes';
import type { Services } from './types';

/**
 * Ponto único de acesso aos dados.
 * - Receitas: Supabase quando o .env está configurado; dados fictícios no modo demonstração.
 * - Comunidade e notificações: Supabase quando configurado (Fase 6); demonstração em memória sem .env.
 * - Itens do Planejador: ainda demonstrativos.
 */
export const services: Services = {
  recipes: isSupabaseConfigured ? supabaseRecipes : demoServices.recipes,
  community: isSupabaseConfigured ? supabaseCommunity : demoCommunity,
  notifications: isSupabaseConfigured ? supabaseNotifications : demoNotificationsService,
  catalog: demoServices.catalog,
};

/** true quando as receitas vêm do banco real. */
export const USING_REAL_RECIPES = isSupabaseConfigured;

export * from './types';
