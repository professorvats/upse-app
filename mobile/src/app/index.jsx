import { useEffect, useRef, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { matchesPlan } from '../plans.mjs';
import { googleLogin, offers, purchase, remember, request, restore, signOut, storeBuild } from '../services';

function Action({ children, onPress, disabled, primary }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.button, primary && s.primary, (pressed || disabled) && { opacity: 0.6 }]}>
    <Text style={[s.action, primary && { color: 'white' }]}>{children}</Text>
  </Pressable>;
}

export default function Practice() {
  const [quizzes, setQuizzes] = useState([]);
  const [total, setTotal] = useState(0);
  const [session, setSession] = useState(null);
  const [game, setGame] = useState(null);
  const [history, setHistory] = useState([]);
  const [section, setSection] = useState('Practice');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [client, setClient] = useState(null);
  const [billing, setBilling] = useState(null);
  const lock = useRef(false);

  async function run(action) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (err) { if (!err.userCancelled) setError(err.message || 'Could not connect. Try again.'); }
    finally { lock.current = false; setBusy(false); }
  }
  async function library(offset = 0) {
    const page = await request('/quizzes?limit=20&offset=' + offset);
    setQuizzes(old => offset ? [...old, ...page.quizzes] : page.quizzes);
    setTotal(page.total);
  }
  useEffect(() => {
    let mounted = true;
    Promise.all([restore(), request('/quizzes?limit=20&offset=0')])
      .then(([player, page]) => {
        if (!mounted) return;
        setSession(player);
        setQuizzes(page.quizzes);
        setTotal(page.total);
      })
      .catch(err => { if (mounted) setError(err.message); })
      .finally(() => { if (mounted) setBusy(false); });
    if (storeBuild) {
      request('/account/config').then(v => setClient(v.clientId)).catch(() => {});
      offers().then(setBilling).catch(() => {});
    }
    return () => { mounted = false; };
  }, []);
  async function start(quiz) {
    const player = session || await remember(await request('/profiles', { name: 'Quiz player' }));
    setSession(player);
    const joined = await request('/rooms', { quizId: quiz.id, profileToken: player.token, durationHours: 24, visibility: 'private', demoPlayers: false, mode: 'solo' });
    setGame(joined);
    await move(joined, '/start', {});
  }
  async function move(current, path = '', body) {
    const room = await request('/rooms/' + current.room.code + path, body, current.token);
    setGame({ ...current, room });
  }
  const room = game?.room;
  const question = room?.question;
  useEffect(() => {
    if (!game || !room?.deadlineAt || room.result || room.canAdvance) return;
    let active = true;
    const timer = setTimeout(async () => {
      if (!active || lock.current) return;
      try {
        const fresh = await request('/rooms/' + room.code, undefined, game.token);
        if (active && !lock.current) setGame({ ...game, room: fresh });
      } catch { if (active) setError('Could not refresh the question. Tap Refresh quiz.'); }
    }, Math.max(300, room.deadlineAt - room.serverTime + 150));
    return () => { active = false; clearTimeout(timer); };
  }, [game, room]);
  async function changeSection(next) {
    setSection(next);
    setGame(null);
    if (next === 'Progress') setHistory(session ? (await request('/profiles/history', undefined, session.token)).entries : []);
  }
  // The callback reads the in-flight lock only when a learner presses a button.
  // eslint-disable-next-line react-hooks/refs
  const buttons = (title, fn, primary = false) => <Action key={title} disabled={busy} primary={primary} onPress={() => run(fn)}>{title}</Action>;
  const scores = new Map();
  for (const entry of history) {
    const subject = entry.quiz.subject || 'General';
    const score = scores.get(subject) || [0, 0];
    scores.set(subject, [score[0] + entry.score, score[1] + entry.quiz.questionCount]);
  }
  return <SafeAreaView style={s.safe}><ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
    <View style={s.brand}><Image source={require('../../assets/icon.png')} style={s.icon} /><Text style={s.word}>Quiz Battle</Text></View>
    {!game && <View style={s.tabs}>{['Practice', 'Progress', 'Account'].map(v => buttons(v, () => changeSection(v), section === v))}</View>}
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {game ? <View style={s.card}>
      <Text style={s.caption}>{room.quiz.title}</Text>
      {room.result ? <><Text style={s.title}>{room.result.score} / {room.result.maxScore} correct</Text>
        {room.review?.map(q => <View key={q.id} style={s.item}><Text style={s.action}>{q.prompt}</Text><Text style={s.body}>{q.explanation}</Text></View>)}
        {buttons('See progress', () => changeSection('Progress'), true)}</> :
        question ? <><Text style={s.caption}>Question {question.number} of {room.quiz.questionCount}</Text>
          {question.context && <Text style={s.body}>{question.context}</Text>}
          <Text style={s.title}>{question.stem || question.prompt}</Text>
          {question.options.map(o => <Action key={o.id} disabled={busy || room.canAdvance} onPress={() => run(() => move(game, '/answers', { questionId: question.id, optionId: o.id, autoAdvance: true }))}>{o.text}</Action>)}
          {room.canAdvance && buttons('Continue to next question', () => move(game, '/advance', { questionId: question.id }), true)}
        </> : buttons('Start quiz', () => move(game, '/start', {}), true)}
      {error && buttons('Refresh quiz', () => move(game))}
      {buttons('Back to practice', () => changeSection('Practice'))}
    </View> : section === 'Practice' ? <>
      <Text style={s.title}>Pick a quiz</Text><Text style={s.body}>Practice free. You have 30 seconds per question.</Text>
      {quizzes.map(q => <Pressable key={q.id} accessibilityRole="button" disabled={busy} style={s.card} onPress={() => run(() => start(q))}>
        <Text style={s.caption}>{q.subject} · {q.questionCount} questions</Text><Text style={s.quiz}>{q.title}</Text>
      </Pressable>)}
      {quizzes.length < total && buttons('More quizzes', () => library(quizzes.length))}
      {!quizzes.length && (busy ? <Text>Loading quizzes…</Text> : buttons('Reload quizzes', () => library()))}
    </> : section === 'Progress' ? <><Text style={s.title}>Your progress</Text>
      {billing?.plus && [...scores].map(([name, [correct, count]]) => <Text key={name} style={s.action}>{name} · {Math.round(correct / count * 100)}% correct</Text>)}
      {history.length ? history.map(h => <View key={h.code} style={s.card}><Text style={s.quiz}>{h.quiz.title}</Text><Text style={s.body}>{h.score} / {h.quiz.questionCount} correct · {new Date(h.finishedAt).toLocaleDateString()}</Text></View>) :
      <Text style={s.body}>{busy ? 'Loading progress…' : 'Complete a quiz to see your score here.'}</Text>}
    </> : <><Text style={s.title}>Your account</Text><View style={s.card}><Text style={s.quiz}>{session?.google ? 'Google connected' : 'Guest practice'}</Text>
      <Text style={s.body}>{session?.google ? 'Your quiz history is available on devices signed in to this account.' : 'This device remembers your completed quizzes.'}</Text>
      {session?.google ? buttons('Sign out', async () => { await signOut(session); setSession(null); setHistory([]); }) :
        client && buttons('Continue with Google', async () => setSession(await googleLogin(session, client)), true)}</View>
      {billing && <View style={s.card}><Text style={s.quiz}>Quiz Battle Plus</Text><Text style={s.body}>See your accuracy for each subject. Basic practice and quiz history are free.</Text>
        {billing.plus ? <Text style={s.action}>Plus active</Text> : [billing.catalog?.monthly, billing.catalog?.annual].filter(matchesPlan).map(pkg =>
          buttons(pkg.product.priceString + (pkg.packageType === 'MONTHLY' ? ' / month' : ' / year'), async () => setBilling({ ...billing, plus: await purchase(pkg) })))}
        <Text style={s.body}>Subscriptions renew until cancelled in Google Play.</Text>
        {buttons('Restore purchases', async () => setBilling({ ...billing, plus: await purchase(null) }))}</View>}
      <View style={s.card}>{session && <Text selectable style={s.caption}>Player ID · {session.profile.id}</Text>}<Text style={s.quiz}>Privacy policy</Text><Text style={s.body}>Quiz Battle stores your player name, quiz answers, scores and completion times on its server to show your history. Your device keeps a session token in secure storage. Connecting Google associates your Google account identifier with your player profile. For Play subscriptions, Google Play processes payment and RevenueCat checks subscription access. Other players may see your name and quiz scores on leaderboards.</Text>
        {buttons('Read privacy policy', () => Linking.openURL('https://quizbattel.expo.app/mobile-privacy.html'))}
        {buttons('Request account deletion', () => Linking.openURL('mailto:hament.mailbox+quizbattel@gmail.com?subject=Quiz%20Battle%20account%20deletion&body=' + encodeURIComponent('Please delete my Quiz Battle profile and quiz history. Player ID: ' + (session?.profile.id || 'unknown'))))}
      </View>
    </>}
  </ScrollView></SafeAreaView>;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8F6F2' },
  page: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 20, gap: 14, paddingBottom: 48 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 }, icon: { width: 38, height: 38, borderRadius: 10 },
  word: { fontSize: 23, fontWeight: '800', color: '#21183B' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 6 },
  title: { fontSize: 30, fontWeight: '800', color: '#241A39' },
  quiz: { fontSize: 20, fontWeight: '700', color: '#241A39' },
  body: { fontSize: 16, lineHeight: 24, color: '#514960' },
  caption: { fontSize: 14, fontWeight: '600', color: '#63469A' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 18, gap: 12, borderColor: '#E5DFEA', borderWidth: 1 },
  item: { gap: 5, marginVertical: 5 },
  button: { minHeight: 46, justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: '#D8CEE5', paddingHorizontal: 14, paddingVertical: 9, backgroundColor: 'white' },
  primary: { backgroundColor: '#4C28A4', borderColor: '#4C28A4' }, action: { fontSize: 16, fontWeight: '600', color: '#352250' },
  error: { fontSize: 16, color: '#9F2533' },
});
