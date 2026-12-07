import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, ApiError, type QuizSummary, type WarmupAnswer, type WarmupQuestion } from '../api';
import { useQuizSound } from '../components/QuizSound';
import { Icon, SubjectIcon } from '../components/Icon';
import { QuestionCredit } from '../components/QuestionCredit';
import { href } from '../router';
import './landing.css';

export function LandingHero({ onPlay, onTimed }: { onPlay: (quiz: QuizSummary) => void; onTimed: () => void }) {
  const [daily, setDaily] = useState(api.cachedDaily);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: number;
    async function refresh() {
      window.clearTimeout(timer);
      try {
        const suggestion = await api.dailyPractice();
        if (!active) return;
        setDaily(suggestion);
        setFailed(false);
        timer = window.setTimeout(refresh, Math.max(1000, suggestion.refreshAt - Date.now()));
      } catch {
        if (active) setFailed(true);
      }
    }
    void refresh();
    return () => { active = false; window.clearTimeout(timer); };
  }, [attempt]);

  const quiz = daily?.quiz;
  return (
    <section className="landing-hero" aria-label="Practice">
      <div className="landing-intro">
        <h1 id="landing-title">Today’s practice</h1>
        <div className="daily-quiz" aria-live="polite">
          {quiz ? <>
            <h2>{quiz.title}</h2>
            <p><SubjectIcon {...quiz} />{quiz.subject}</p>
          </> : <p>{failed ? 'Couldn’t load today’s quiz.' : daily ? 'There’s no featured quiz today.' : 'Finding today’s quiz…'}</p>}
        </div>
        <div className="landing-actions">
          {quiz && <button type="button" className="btn landing-solo" onClick={() => onPlay(quiz)}>Play quiz <Icon name="arrowRight" /></button>}
          {failed && <button type="button" className="btn landing-solo" onClick={() => setAttempt(value => value + 1)}>Try again</button>}
          <button type="button" className="btn landing-quiet" onClick={onTimed}>Timed practice <Icon name="clock" /></button>
        </div>
      </div>
      <Warmup />
    </section>
  );
}

type WarmupCard = {
  question: WarmupQuestion;
  answer?: WarmupAnswer & { optionId: string };
  unavailable?: boolean;
};

function Warmup() {
  const sound = useQuizSound();
  const [cards, setCards] = useState<WarmupCard[]>([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [direction, setDirection] = useState(0);
  const face = useRef<HTMLElement>(null);
  const heading = useRef<HTMLParagraphElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const suppressClickUntil = useRef(0);
  const busy = useRef(false);
  const { question, answer, unavailable } = cards[index] ?? {};

  useEffect(() => {
    let active = true;
    api.warmup()
      .then(next => { if (active && next) setCards([{ question: next }]); })
      .catch((err: Error) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (question && !cards[index + 1]) void api.warmup(question.id).catch(() => {});
  }, [cards, index, question]);

  useLayoutEffect(() => {
    if (direction) heading.current?.focus({ preventScroll: true });
  }, [index, direction]);

  function updateCard(patch: Partial<WarmupCard>) {
    setCards(current => current.map((card, i) => i === index ? { ...card, ...patch } : card));
  }

  async function move(step: -1 | 1) {
    const target = question ? index + step : 0;
    if (target < 0 || loading || busy.current) return;
    busy.current = true;
    setLoading(true);
    setError('');
    try {
      let next = cards[target];
      if (!next) {
        const fetched = await api.warmup(question?.id);
        if (!fetched) {
          setError('No warm-up questions are available yet.');
          return;
        }
        next = { question: fetched };
      }
      if (question && face.current?.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const side = -step;
        await face.current.animate([
          { transform: 'translateX(0) rotate(-1.5deg)', opacity: 1 },
          { transform: `translateX(${side * 40}%) rotate(${side * 5}deg)`, opacity: 1, offset: .35 },
          { transform: `translateX(${side * 100}vw) rotate(${side * 14}deg)`, opacity: 0 },
        ], { duration: 205, easing: 'ease-in', fill: 'forwards' }).finished;
      }
      if (!cards[target]) setCards(current => [...current, next]);
      setDirection(step);
      setIndex(target);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t load a question.');
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  async function checkAnswer(optionId: string) {
    if (!question || answer?.correct || loading || busy.current || unavailable) return;
    busy.current = true;
    setChecking(true);
    sound.play('select');
    setError('');
    try {
      const result = await api.answerWarmup(question.id, optionId);
      sound.play(result.correct ? 'correct' : 'incorrect');
      updateCard({ answer: { ...result, optionId } });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t check this answer.');
      if (err instanceof ApiError && err.status === 404) updateCard({ unavailable: true });
    } finally {
      busy.current = false;
      setChecking(false);
    }
  }

  const feedback = error || (checking ? 'Checking your answer…'
    : answer?.correct ? `Correct! ${answer.explanation}` : answer ? 'Try another answer.' : '');

  return (
    <section className="warmup" aria-label="Quick warm-up" aria-busy={loading || checking}>
      <div className="warmup-stack">
        <span className="warmup-back warmup-back--far" aria-hidden="true" />
        <span className="warmup-back warmup-back--near" aria-hidden="true" />
        <article className="landing-warmup" key={index} ref={face} data-direction={direction}
          onTouchStart={event => {
            const point = event.touches[0];
            touch.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
          }}
          onTouchCancel={() => { touch.current = null; }}
          onTouchEnd={event => {
            const start = touch.current;
            touch.current = null;
            if (!start || event.touches.length) return;
            const point = event.changedTouches[0];
            const dx = point.clientX - start.x;
            if (Math.abs(dx) < 55 || Math.abs(dx) < 1.5 * Math.abs(point.clientY - start.y)) return;
            suppressClickUntil.current = Date.now() + 350;
            void move(dx < 0 ? 1 : -1);
          }}
          onClickCapture={event => {
            if (event.detail && Date.now() < suppressClickUntil.current) { event.preventDefault(); event.stopPropagation(); }
          }}>
          <div className="warmup-top">
            <h2><Icon name="bulb" size={18} />Quick warm-up</h2>
            {question && <span className="warmup-subject"><SubjectIcon {...question} />{question.subject}</span>}
          </div>
          <div className="warmup-body panel-scroll" role="region" aria-label="Warm-up question and answers" tabIndex={0}>
            {question?.context && <p className="warmup-context">{question.context}</p>}
            <p className="warmup-question" id="warmup-question" ref={heading} tabIndex={-1}>
              {question?.prompt ?? (loading ? 'Loading a question…' : error ? 'Question unavailable' : 'No warm-up questions are available yet.')}
            </p>
            {question && <div className="warmup-answers" role="group" aria-labelledby="warmup-question">
              {question.options.map((option, position) => (
                <button key={option.id} type="button" disabled={unavailable}
                  aria-pressed={answer?.optionId === option.id} aria-disabled={answer?.correct || loading || checking || undefined}
                  data-result={answer?.optionId === option.id ? (answer.correct ? 'correct' : 'incorrect') : undefined}
                  onClick={() => void checkAnswer(option.id)}>
                  <span className="warmup-letter" aria-hidden="true">{String.fromCharCode(65 + position)}</span>
                  <span>{option.text}</span>
                  {answer?.optionId === option.id && <Icon name={answer.correct ? 'check' : 'x'} size={18} />}
                </button>
              ))}
            </div>}
            <p className="warmup-feedback" role="status">{feedback}</p>
            <QuestionCredit source={question?.source} linkToSource={answer?.correct} />
          </div>
          <nav className="warmup-controls" aria-label="Warm-up cards">
            <button type="button" className="btn btn--secondary" aria-label="Previous card" disabled={!index} aria-disabled={loading || checking || undefined}
              onClick={() => void move(-1)}><Icon name="arrowLeft" /> Previous</button>
            <button type="button" className="btn btn--primary" aria-disabled={loading || checking || undefined}
              onClick={() => void move(1)}>{question ? 'Next' : 'Try again'} <Icon name="arrowRight" /></button>
          </nav>
        </article>
      </div>
      <nav className="warmup-subject-links" aria-label="Browse quiz subjects">
        <a className="btn btn--secondary" href={href.browse('library')}>All subjects</a>
        <a className="btn btn--secondary" href={href.browse('library', new URLSearchParams({ subject: 'school-maths' }))}>
          <Icon name="maths" size={16} /> School maths
        </a>
      </nav>
    </section>
  );
}
