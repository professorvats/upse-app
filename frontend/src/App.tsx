import { useRoute } from './router';
import { QuizPicker } from './screens/QuizPicker';
import { Setup } from './screens/Setup';
import { RoomScreen } from './screens/RoomScreen';

export function App() {
  const route = useRoute();
  switch (route.name) {
    case 'setup':
      return <Setup key={route.quizId} quizId={route.quizId} initialMode={route.mode} />;
    case 'room':
      return <RoomScreen key={route.code} code={route.code} />;
    default:
      return <QuizPicker />;
  }
}
