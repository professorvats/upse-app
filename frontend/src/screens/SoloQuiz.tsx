import { Icon } from '../components/Icon';
import { useRoomActions } from '../components/OpenRooms';
import { SoloSetup } from '../components/SoloSetup';
import { href } from '../router';
import { AppBar } from '../components/ui';

export function SoloQuiz() {
  const actions = useRoomActions();
  return <div className="container">
    <AppBar />
    <main className="card room-setup solo-setup" id="main-content" tabIndex={-1}>
      <a className="back-link" href={href.browse('library')}><Icon name="arrowLeft" />Quiz library</a>
      <h1 className="hero__title">Solo quiz</h1>
      <SoloSetup actions={actions} />
    </main>
  </div>;
}
