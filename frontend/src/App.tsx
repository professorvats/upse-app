import { History } from './screens/History';
import { InviteInbox } from './components/GlobalInvites';
import { useRoute } from './router';
import { ProfileProvider } from './profile';
import { SoloQuiz } from './screens/SoloQuiz';
import { Home } from './screens/Home';
import { QuizPage } from './screens/QuizPage';
import { RoomRoute } from './screens/Room';

export function App() {
  const route = useRoute();
  return (
    <ProfileProvider>
      <InviteInbox currentRoom={route.name === 'room' ? route.code : undefined} />
      {route.name === 'quiz' ? <QuizPage key={route.quizId} quizId={route.quizId} />
        : route.name === 'room' ? <RoomRoute key={route.code} code={route.code} />
        : route.name === 'solo' ? <SoloQuiz />
        : route.name === 'history' ? <History /> : <Home tab={route.tab} />}
    </ProfileProvider>
  );
}
