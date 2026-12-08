import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';

import { AuthProvider } from './auth';
import { Layout } from './components/Layout';
import { AccessPage } from './pages/AccessPage';
import { AuditPage } from './pages/AuditPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { HomePage } from './pages/HomePage';
import { NotificationsPage } from './pages/NotificationsPage';
import { PlannerPage } from './pages/PlannerPage';
import { RecipeEditorPage } from './pages/RecipeEditorPage';
import { RecipesPage } from './pages/RecipesPage';
import { SettingsPage } from './pages/SettingsPage';
import { TeamPage } from './pages/TeamPage';

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <Navigate to="/inicio" replace /> },
      { path: 'inicio', element: <HomePage /> },
      { path: 'receitas', element: <RecipesPage /> },
      { path: 'receitas/nova', element: <RecipeEditorPage /> },
      { path: 'receitas/:id', element: <RecipeEditorPage /> },
      { path: 'categorias', element: <CategoriesPage /> },
      { path: 'planejador', element: <PlannerPage /> },
      { path: 'acessos', element: <AccessPage /> },
      { path: 'equipe', element: <TeamPage /> },
      { path: 'notificacoes', element: <NotificationsPage /> },
      { path: 'configuracoes', element: <SettingsPage /> },
      { path: 'auditoria', element: <AuditPage /> },
      { path: '*', element: <Navigate to="/inicio" replace /> },
    ],
  },
]);

export function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  );
}
