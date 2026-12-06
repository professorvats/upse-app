import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, type WarmupAnswer, type WarmupQuestion } from '../api';
import { Icon } from '../components/Icon';
import './landing.css';

export function LandingHero({ onBrowse, children }: {
  onBrowse: () => void;
  children: ReactNode;
}) {
  return (
    <section className="landing-hero" aria-labelledby="landing-title">
      <div className="landing-intro">
        <h1 id="landing-title">Make revision <em>a match.</em></h1>
        <p>Practice for UPSC Prelims with topic quizzes. Play solo or challenge friends in a room everyone can finish on their own time.</p>
        <div className="landing-actions">
          <button type="button" className="btn btn--lg landing-solo" onClick={onBrowse}>Browse quizzes <Icon name="arrowRight" size={18} /></button>
        </div>
        {children}
      </div>
      <Warmup />
    </section>
  );
}

function Warmup() {
  const [question, setQuestion] = useState<WarmupQuestion | null>(null);
  const [answer, setAnswer] = useState<(WarmupAnswer & { optionId: string })>();
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLParagraphElement>(null);
  const focusQuestion = useRef(false);

  useEffect(() => {
    let active = true;
    api.warmup()
      .then(next => { if (active) setQuestion(next); })
      .catch((err: Error) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useLayoutEffect(() => {
    if (!focusQuestion.current || !question) return;
    focusQuestion.current = false;
    if (body.current) body.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [question]);

  async function nextQuestion() {
    setLoading(true);
    setError('');
    try {
      const next = await api.warmup(question?.id);
      focusQuestion.current = true;
      setQuestion(next);
      setAnswer(undefined);
      setUnavailable(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t load a question.');
    } finally {
      setLoading(false);
    }
  }

  async function checkAnswer(optionId: string) {
    if (!question || answer?.correct || loading || checking || unavailable) return;
    setChecking(true);
    setError('');
    try {
      const result = await api.answerWarmup(question.id, optionId);
      setAnswer({ ...result, optionId });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t check this answer.');
      setUnavailable(err instanceof ApiError && err.status === 404);
    } finally {
      setChecking(false);
    }
  }

  const showNext = answer?.correct || unavailable || (!question && !loading);
  return (
    <section className="landing-warmup" aria-labelledby="warmup-title" aria-busy={loading || checking}>
      <div className="warmup-top">
        <h2 id="warmup-title"><Icon name="bulb" size={18} />Quick warm-up</h2>
      </div>
      <div className="warmup-body" ref={body} role="region" aria-label="Warm-up question" tabIndex={question ? 0 : undefined}>
        {question ? <>
          {question.context && <p className="warmup-context">{question.context}</p>}
          <p className="warmup-question" id="warmup-question" ref={heading} tabIndex={-1}>{question.prompt}</p>
          <div className="warmup-answers" role="group" aria-labelledby="warmup-question">
            {question.options.map((option, index) => (
              <button key={option.id} type="button" disabled={loading || checking || unavailable}
                aria-pressed={answer?.optionId === option.id} aria-disabled={answer?.correct || undefined}
                data-result={answer?.optionId === option.id ? (answer.correct ? 'correct' : 'incorrect') : undefined}
                onClick={() => void checkAnswer(option.id)}>
                <span className="warmup-letter" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
                <span>{option.text}</span>
                {answer?.optionId === option.id && <Icon name={answer.correct ? 'check' : 'x'} size={18} />}
              </button>
            ))}
          </div>
        </> : <p className="warmup-question">{loading ? 'Loading a question…' : error ? 'Question unavailable' : 'No warm-up questions are available yet.'}</p>}
      </div>
      <div className="warmup-feedback" role="status" tabIndex={answer?.correct ? 0 : undefined}>
        {error || (loading && question ? 'Loading the next question…' : checking ? 'Checking your answer…'
          : answer?.correct ? `Correct! ${answer.explanation}` : answer ? 'Try another answer.'
          : question ? 'Pick an answer to reveal the explanation.' : '')}
      </div>
      <button type="button" className="btn btn--accent warmup-next" data-visible={!!showNext}
        disabled={!showNext || loading || checking} onClick={() => void nextQuestion()}>
        {!question ? 'Try again' : 'Next question'}<Icon name="arrowRight" size={16} />
      </button>
    </section>
  );
}
