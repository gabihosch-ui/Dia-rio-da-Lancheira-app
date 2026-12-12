import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { colors } from '@/theme/tokens';

/** Poses da animação oficial da abertura: o bolinho crescendo na forminha. */
const POSES = [
  require('../../../assets/images/abertura/bolinho-1.jpg'),
  require('../../../assets/images/abertura/bolinho-2.jpg'),
  require('../../../assets/images/abertura/bolinho-3.jpg'),
  require('../../../assets/images/abertura/bolinho-4.jpg'),
];
const LAST = POSES.length - 1;
/** Tempo de cada pose, igual ao da animação original. */
const POSE_MS = 340;
/** Tempo com o bolinho já crescido antes de mostrar o app. */
const FINAL_MS = 600;
const FADE_OUT_MS = 250;
/** Se as imagens não carregarem neste tempo, segue sem esperar: a abertura nunca trava o app. */
const LOAD_LIMIT_MS = 1500;

/**
 * Abertura animada, mostrada uma vez ao iniciar o app, logo depois da tela nativa
 * (que no Android só aceita cor e uma imagem dentro de um círculo).
 * Fica por cima do app; quem usa retira o componente em `onFinish`.
 */
export function Opening({
  appReady,
  onStart,
  onFinish,
}: {
  /** Enquanto for false, o bolinho crescido continua na tela (ex.: sessão carregando). */
  appReady: boolean;
  /** A animação está pronta para aparecer: hora de esconder a tela nativa. */
  onStart: () => void;
  onFinish: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const [loaded, setLoaded] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const [step, setStep] = useState(0);
  const [played, setPlayed] = useState(false);
  const started = loaded >= POSES.length || timedOut;
  const pose = reducedMotion ? LAST : step;
  const leaving = played && appReady;

  useEffect(() => {
    const t = setTimeout(() => setTimedOut(true), LOAD_LIMIT_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (started) onStart();
  }, [started, onStart]);

  useEffect(() => {
    if (!started) return;
    const t = pose < LAST ? setTimeout(() => setStep(pose + 1), POSE_MS) : setTimeout(() => setPlayed(true), FINAL_MS);
    return () => clearTimeout(t);
  }, [started, pose]);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(onFinish, FADE_OUT_MS);
    return () => clearTimeout(t);
  }, [leaving, onFinish]);

  const countLoaded = () => setLoaded((n) => n + 1);

  return (
    <Animated.View
      style={[
        styles.cover,
        { opacity: leaving ? 0 : 1, transitionProperty: 'opacity', transitionDuration: FADE_OUT_MS },
      ]}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Diário da Lancheira"
    >
      {POSES.map((source, i) => (
        <Animated.View
          key={i}
          style={[
            StyleSheet.absoluteFill,
            { opacity: i <= pose ? 1 : 0, transitionProperty: 'opacity', transitionDuration: 120 },
          ]}
        >
          <Image
            source={source}
            contentFit="cover"
            style={StyleSheet.absoluteFill}
            onLoad={countLoaded}
            onError={countLoaded}
          />
        </Animated.View>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, zIndex: 10, backgroundColor: colors.opening },
});
