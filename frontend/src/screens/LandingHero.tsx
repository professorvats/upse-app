import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, type WarmupAnswer, type WarmupQuestion } from '../api';
import { useQuizSound } from '../components/QuizSound';
import { Icon, SubjectIcon } from '../components/Icon';
import './landing.css';

export function LandingHero({ onBrowse, children }: {
  onBrowse: () => void;
  children: ReactNode;
}) {
  return (
    <section className="landing-hero" aria-labelledby="landing-title">
      <div className="landing-intro">
        <h2 id="landing-title">What will you <em>practice today?</em></h2>
        <p>Choose a UPSC topic or a Class 6–12 maths quiz. Practice on your own or share a room with friends.</p>
        <div className="landing-actions">
          <a href="#/solo-quiz" className="btn btn--lg landing-solo">Timed practice <Icon name="clock" size={18} /></a>
          <button type="button" className="btn btn--lg btn--secondary" onClick={onBrowse}>Quiz library <Icon name="arrowRight" size={18} /></button>
        </div>
        {children}
      </div>
      <Warmup />
    </section>
  );
}

type WarmupCard = {
  question: WarmupQuestion;
  answer?: WarmupAnswer & { optionId: string };
  unavailable?: boolean;
  deadline?: number;
};

function Warmup() {
  const sound = useQuizSound();
  const [cards, setCards] = useState<WarmupCard[]>([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [showFullText, setShowFullText] = useState(false);
  const [error, setError] = useState('');
  const [direction, setDirection] = useState(0);
  const [now, setNow] = useState(Date.now);
  const deadline = cards[index]?.deadline;
  const solved = cards[index]?.answer?.correct;
  useEffect(() => {
    if (!deadline || solved) return;
    const timer = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= deadline) window.clearInterval(timer);
    }, 200);
    return () => window.clearInterval(timer);
  }, [deadline, solved]);
  const seconds = deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 30;
  const face = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLParagraphElement>(null);
  const fullHeading = useRef<HTMLHeadingElement>(null);
  const fullToggle = useRef<HTMLButtonElement>(null);
  const touch = useRef<{x: number; y: number} | null>(null);
  const suppressClickUntil = useRef(0);
  const busy = useRef(false);
  const { question, answer, unavailable } = cards[index] ?? {};

  useEffect(() => {
    let active = true;
    api.warmup()
      .then(next => { if (active && next) setCards([{question: next}]); })
      .catch((err: Error) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useLayoutEffect(() => {
    if (!direction) return;
    heading.current?.focus({ preventScroll: true });
  }, [index, direction]);

  useLayoutEffect(() => {
    if (showFullText) fullHeading.current?.focus();
  }, [showFullText]);

  function updateCard(patch: Partial<WarmupCard>) {
    setCards(current => current.map((card, i) => i === index ? {...card, ...patch} : card));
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
        next = {question: fetched};
      }
      if (question && face.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        await face.current.animate([
          { transform: 'none', opacity: 1 },
          { transform: `translateX(${-step * 22}%) rotate(${-step * 3}deg)`, opacity: 0 },
        ], { duration: 145, easing: 'ease-in', fill: 'forwards' }).finished;
      }
      if (!cards[target]) setCards(current => [...current, next]);
      setShowFullText(false);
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
    if ((deadline && Date.now() >= deadline) || !question || answer?.correct || loading || busy.current || unavailable) return;
    busy.current = true;
    setChecking(true);
    sound.play('select');
    setError('');
    try {
      const result = await api.answerWarmup(question.id, optionId);
      sound.play(result.correct ? 'correct' : 'incorrect');
      updateCard({answer: { ...result, optionId }});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t check this answer.');
      if (err instanceof ApiError && err.status === 404) updateCard({unavailable: true});
    } finally {
      busy.current = false;
      setChecking(false);
    }
  }

  const feedback = error || (loading && question ? 'Loading question…' : checking ? 'Checking your answer…'
    : answer?.correct ? `Correct! ${answer.explanation}` : seconds === 0 ? 'Time’s up. Restart the timer or try the next card.'
      : answer ? 'Try another answer.' : question ? 'Pick an answer to reveal the explanation.' : '');

  function renderChoices(options: WarmupQuestion['options'], labelId: string) {
    return <div className="warmup-answers" role="group" aria-labelledby={labelId}>
      {options.map((option, position) => (
        <button key={option.id} type="button" disabled={loading || checking || unavailable || seconds === 0}
          aria-pressed={answer?.optionId === option.id} aria-disabled={answer?.correct || undefined}
          data-result={answer?.optionId === option.id ? (answer.correct ? 'correct' : 'incorrect') : undefined}
          onClick={() => void checkAnswer(option.id)}>
          <span className="warmup-letter" aria-hidden="true">{String.fromCharCode(65 + position)}</span>
          <span className="warmup-answer-text">{option.text}</span>
          {answer?.optionId === option.id && <Icon name={answer.correct ? 'check' : 'x'} size={18} />}
        </button>
      ))}
    </div>;
  }

  return (
    <section className="warmup" aria-labelledby="warmup-title" aria-busy={loading || checking}>
      <div className="warmup-stack">
        <article className="landing-warmup"
          onTouchStart={event => {
            const point = event.touches[0];
            touch.current = event.touches.length === 1 ? {x:point.clientX, y:point.clientY} : null;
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
            if (event.detail && Date.now() < suppressClickUntil.current) {event.preventDefault(); event.stopPropagation();}
          }}>
          <div className="warmup-top">
            <h2 id="warmup-title"><span className="warmup-topic-icon" aria-hidden="true">{question ? <SubjectIcon {...question} /> : <Icon name="bulb" size={18} />}</span>Quick warm-up</h2>
            <button type="button" className="btn btn--secondary btn--sm" ref={fullToggle} disabled={!question || loading}
              aria-expanded={showFullText} aria-controls="warmup-full-text" onClick={() => setShowFullText(value => !value)}>
              Full text
            </button>
          </div>
          <div className="warmup-body" key={index} ref={face} data-direction={direction} role="region" aria-label="Warm-up question">
            <div className="warmup-prompt-slot">
              <p className="warmup-question" id="warmup-question" ref={heading} tabIndex={-1}>
                {question?.prompt ?? (loading ? 'Loading a question…' : error ? 'Question unavailable' : 'No warm-up questions are available yet.')}
              </p>
            </div>
            <div className="warmup-timer">
              {question && !solved && (deadline && seconds > 0 ? <span role="timer"><Icon name="clock" /> {seconds}s left</span> :
                <button className="btn btn--secondary btn--sm" disabled={checking || loading} onClick={() => {
                  const time = Date.now();
                  setNow(time);
                  updateCard({ deadline: time + 30000 });
                }}>{deadline ? 'Restart 30s timer' : 'Start 30s timer'}</button>)}
            </div>
            {renderChoices(question?.options.slice(0, 4) ?? [], 'warmup-question')}
          </div>
          <div className="warmup-feedback" role="status"><span>{feedback}</span></div>
          <nav className="warmup-controls" aria-label="Warm-up cards">
            <button type="button" className="btn btn--secondary" aria-label="Previous card" disabled={!index || loading || checking} onClick={() => void move(-1)}>
              <Icon name="arrowLeft" /> Previous
            </button>
            <button type="button" className="btn btn--primary" disabled={loading || checking} onClick={() => void move(1)}>
              {question ? 'Next' : 'Try again'} <Icon name="arrowRight" />
            </button>
          </nav>
        </article>
      </div>
      <section id="warmup-full-text" className="card warmup-full-text" aria-labelledby="warmup-full-question" hidden={!showFullText}>
        {question && showFullText && <>
          {question.context && <p className="warmup-context">{question.context}</p>}
          <h3 id="warmup-full-question" ref={fullHeading} tabIndex={-1}>{question.prompt}</h3>
          {renderChoices(question.options, 'warmup-full-question')}
          <p className="small">{feedback}</p>
          <div><button type="button" className="btn btn--secondary btn--sm" onClick={() => {
            setShowFullText(false);
            fullToggle.current?.focus();
          }}>Back to card</button></div>
        </>}
      </section>
    </section>
  );
}
