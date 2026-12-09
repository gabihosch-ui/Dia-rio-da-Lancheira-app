import { isSupabaseConfigured } from '@/lib/supabase';

import { demoServices } from './demo';
import { demoCommunity, demoNotificationsService } from './demo-community';
import { supabaseCommunity, supabaseNotifications } from './supabase-community';
import { supabasePlanner } from './supabase-planner';
import { supabaseRecipes } from './supabase-recipes';
import type { Services } from './types';

/**
 * Ponto único de acesso aos dados.
 * - Receitas: Supabase quando o .env está configurado; dados fictícios no modo demonstração.
 * - Planejador: Supabase (tabelas com RLS por pessoa) quando configurado (Fase 4).
 * - Comunidade e notificações: Supabase quando configurado (Fase 6); demonstração em memória sem .env.
 */
export const services: Services = {
  recipes: isSupabaseConfigured ? supabaseRecipes : demoServices.recipes,
  planner: isSupabaseConfigured ? supabasePlanner : demoServices.planner,
  community: isSupabaseConfigured ? supabaseCommunity : demoCommunity,
  notifications: isSupabaseConfigured ? supabaseNotifications : demoNotificationsService,
  catalog: demoServices.catalog,
};

/** true quando as receitas vêm do banco real. */
export const USING_REAL_RECIPES = isSupabaseConfigured;

export * from './types';
