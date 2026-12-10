import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';

import { AuthProvider, useAuth } from './auth';
import { Layout } from './components/Layout';
import { SecurityPage } from './components/Mfa';
import { AccessPage } from './pages/AccessPage';
import { AuditPage } from './pages/AuditPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { HomePage } from './pages/HomePage';
import { ModerationPage } from './pages/ModerationPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { PlannerPage } from './pages/PlannerPage';
import { RecipeEditorPage } from './pages/RecipeEditorPage';
import { RecipesPage } from './pages/RecipesPage';
import { SettingsPage } from './pages/SettingsPage';
import { SubscriptionsPage } from './pages/SubscriptionsPage';
import { TeamPage } from './pages/TeamPage';

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <StartPage /> },
      { path: 'inicio', element: <HomePage /> },
      { path: 'receitas', element: <RecipesPage /> },
      { path: 'receitas/nova', element: <RecipeEditorPage /> },
      { path: 'receitas/:id', element: <RecipeEditorPage /> },
      { path: 'categorias', element: <CategoriesPage /> },
      { path: 'planejador', element: <PlannerPage /> },
      { path: 'acessos', element: <AccessPage /> },
      { path: 'assinaturas', element: <SubscriptionsPage /> },
      { path: 'equipe', element: <TeamPage /> },
      { path: 'notificacoes', element: <NotificationsPage /> },
      { path: 'configuracoes', element: <SettingsPage /> },
      { path: 'auditoria', element: <AuditPage /> },
      { path: 'moderacao', element: <ModerationPage /> },
      { path: 'seguranca', element: <SecurityPage /> },
      { path: '*', element: <StartPage /> },
    ],
  },
]);

/** Moderador(a) sem papel de conteúdo entra direto na fila de moderação. */
function StartPage() {
  const { canEditRecipes } = useAuth();
  return <Navigate to={canEditRecipes ? '/inicio' : '/moderacao'} replace />;
}

export function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  );
}
