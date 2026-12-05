import { useRoute } from './router';
import { ProfileProvider } from './profile';
import { Home } from './screens/Home';
import { QuizPage } from './screens/QuizPage';
import { RoomRoute } from './screens/Room';

export function App() {
  const route = useRoute();
  return (
    <ProfileProvider>
      {route.name === 'quiz' ? <QuizPage key={route.quizId} quizId={route.quizId} />
        : route.name === 'room' ? <RoomRoute key={route.code} code={route.code} />
        : <Home />}
    </ProfileProvider>
  );
}
