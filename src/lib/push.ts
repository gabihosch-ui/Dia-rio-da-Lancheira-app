/**
 * Notificações push (avisos no celular) com expo-notifications.
 *
 * Limitações conhecidas (docs da Expo, SDK 58):
 *  * No Expo Go para Android o push remoto não existe desde o SDK 53: é preciso
 *    um app de teste instalado (development build, `eas build --profile development`).
 *  * O token do Expo exige o ID do projeto EAS (`extra.eas.projectId` no app.json),
 *    criado com `npx.cmd eas-cli@latest init`.
 *  * Simuladores/emuladores sem Google Play não recebem push.
 * Nesses casos o app continua funcionando e as notificações aparecem só na tela
 * Notificações. O módulo é carregado sob demanda para não falhar no Expo Go.
 */
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { services } from '@/services';

export type PushSupport = 'ok' | 'web' | 'expo_go_android' | 'no_project' | 'not_device';

let currentToken: string | null = null;

export function projectId(): string | null {
  const id = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  return typeof id === 'string' && id ? id : null;
}

export function pushSupport(): PushSupport {
  if (Platform.OS === 'web') return 'web';
  if (Platform.OS === 'android' && Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return 'expo_go_android';
  }
  if (!Device.isDevice) return 'not_device';
  if (!projectId()) return 'no_project';
  return 'ok';
}

export const PUSH_SUPPORT_MESSAGE: Record<Exclude<PushSupport, 'ok'>, string> = {
  web: 'Avisos no celular só funcionam no app instalado.',
  expo_go_android:
    'No Expo Go para Android os avisos no celular não funcionam. Eles aparecem no app de teste instalado (development build).',
  no_project: 'Os avisos no celular serão ligados quando o projeto do app for criado na Expo (EAS).',
  not_device: 'Avisos no celular só funcionam em um aparelho de verdade.',
};

async function loadModule() {
  return import('expo-notifications');
}

/** Configura como o aviso aparece com o app aberto. Chamar uma vez. */
export async function configurePushPresentation() {
  if (pushSupport() !== 'ok') return;
  const Notifications = await loadModule();
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Avisos',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
}

/**
 * Liga os avisos no celular e registra o aparelho no servidor.
 * ask=false só registra se a permissão já foi dada (sem abrir pergunta).
 */
export async function enablePush(ask: boolean): Promise<'enabled' | 'denied' | Exclude<PushSupport, 'ok'>> {
  const support = pushSupport();
  if (support !== 'ok') return support;
  const Notifications = await loadModule();
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted' && ask) {
    status = (await Notifications.requestPermissionsAsync()).status;
  }
  if (status !== 'granted') return 'denied';
  const token = (await Notifications.getExpoPushTokenAsync({ projectId: projectId()! })).data;
  await services.notifications.registerPushDevice(token, Platform.OS === 'ios' ? 'ios' : 'android');
  currentToken = token;
  return 'enabled';
}

/** Este aparelho já está registrado para receber avisos nesta sessão do app? */
export function pushEnabledHere(): boolean {
  return currentToken !== null;
}

/** Ao sair da conta: o aparelho deixa de receber avisos desta conta. */
export async function disablePushForThisDevice() {
  if (!currentToken) return;
  const token = currentToken;
  currentToken = null;
  try {
    await services.notifications.unregisterPushDevice(token);
  } catch {
    // Sem conexão: o servidor remove tokens inválidos ao tentar enviar.
  }
}

/** Ao tocar num aviso: devolve a publicação relacionada, se houver. */
export async function listenToTaps(
  onPost: (postId: string) => void,
  onSubscription?: () => void,
): Promise<() => void> {
  if (pushSupport() !== 'ok') return () => {};
  const Notifications = await loadModule();
  const handle = (data: Record<string, unknown> | undefined) => {
    const id = data?.publicacao_id;
    if (typeof id === 'string') onPost(id);
    else if (typeof data?.tipo === 'string' && data.tipo.startsWith('assinatura_')) onSubscription?.();
  };
  const last = await Notifications.getLastNotificationResponseAsync();
  if (last) handle(last.notification.request.content.data);
  const sub = Notifications.addNotificationResponseReceivedListener((r) => handle(r.notification.request.content.data));
  return () => sub.remove();
}
