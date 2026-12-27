import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/useAuth';

import useHomeMotion from './useHomeMotion';
import '../styles/motion.css';

function Ticker() {
  const [paused, setPaused] = useState(false);
  const words = ['Campus only', 'Photo first', 'Verified students', 'Moderated', 'Nothing but net'];
  return (
    <div className="ticker">
      <div
        aria-hidden="true"
        className="ticker-strip"
        style={{ animationPlayState: paused ? 'paused' : 'running' }}
      >
        {[0, 1].map((copy) => (
          <div key={copy}>
            {words.map((word) => (
              <span key={word}>{word}</span>
            ))}
          </div>
        ))}
      </div>
      <button type="button" onClick={() => setPaused(!paused)}>
        {paused ? 'Play' : 'Pause'} ticker
      </button>
    </div>
  );
}

function SafetyCard({ title, hint, children }) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  return (
    <button
      type="button"
      className="safety-card"
      aria-expanded={open || preview}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') setPreview(true);
      }}
      onPointerLeave={() => setPreview(false)}
      onClick={() => {
        setPreview(false);
        setOpen(!open);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setOpen(false);
          setPreview(false);
        }
      }}
    >
      <span className="face">
        <small>Safety</small>
        <strong>{title}</strong>
        <span>{hint}</span>
      </span>
      <span className="face back">
        <strong>{title}</strong>
        {children}
      </span>
    </button>
  );
}

function Walkthrough() {
  const [caption, setCaption] = useState('Library roof at golden hour.');
  const [post, setPost] = useState(null);
  const [liked, like] = useState(false);
  const [following, follow] = useState(false);
  const [messages, setMessages] = useState([]);
  const steps = [
    [
      'Verify',
      'Get in with your campus email',
      <div key="verify">
        <p className="sample">aarav@campus.edu</p>
        <strong>Campus domain verified</strong>
        <p>No campus address? Ask your admin for an invite code.</p>
      </div>,
    ],
    [
      'Post',
      'Share a photo with a short caption',
      <div key="post">
        <img src="/sunset.svg" alt="Golden sun over green hills" />
        <textarea
          aria-label="Sample caption"
          maxLength={500}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
        />
        <button className="btn-primary" onClick={() => setPost(caption)}>
          Post
        </button>{' '}
        {caption.length} / 500
      </div>,
    ],
    [
      'Like',
      'Tap once to like a post',
      <div key="like">
        <strong>Arya Mehta</strong>
        <img src="/sunset.svg" alt="Golden sun over green hills" />
        <p role="status">
          {post === null ? 'Library roof at golden hour.' : 'Posted in this example. ' + post}
        </p>
        <button aria-pressed={liked} onClick={() => like(!liked)}>
          {liked ? '♥ Liked' : '♡ Like'} · {128 + Number(liked)}
        </button>
      </div>,
    ],
    [
      'Comment',
      'Keep the thread going',
      <form
        key="thread"
        onSubmit={(e) => {
          e.preventDefault();
          const field = e.currentTarget.elements.reply;
          if (field.value.trim()) {
            setMessages([...messages, field.value]);
            field.value = '';
          }
        }}
      >
        <p className="sample">
          <b>Kai</b> · That light is unreal.
        </p>
        <div aria-live="polite">
          {messages.map((m, i) => (
            <p key={i}>
              <b>You</b> · {m}
            </p>
          ))}
        </div>
        <input
          name="reply"
          aria-label="Sample comment"
          placeholder="Add a comment"
          maxLength={300}
          required
        />
        <button>Send</button>
      </form>,
    ],
    [
      'Follow',
      'Follow people from your campus',
      <div key="follow" className="sample">
        <b>Priya Roy</b>
        <p>{212 + Number(following)} followers</p>
        <button aria-pressed={following} onClick={() => follow(!following)}>
          {following ? 'Following' : 'Follow'}
        </button>
      </div>,
    ],
    [
      'Explore',
      'See what’s trending on campus',
      <ol key="explore">
        {['Open mic at the quad', 'Library roof at golden hour', 'Last game of the season'].map(
          (title) => (
            <li key={title}>{title}</li>
          ),
        )}
      </ol>,
    ],
  ];
  return (
    <section id="how">
      <div className="stage">
        <h2>
          A day <br />
          on Swish
        </h2>
        <p>Try these examples. Everything stays on this page.</p>
        <div className="story">
          {steps.map(([name, title, body], i) => (
            <article key={name}>
              <small>
                0{i + 1} / {name}
              </small>
              <h3>{title}</h3>
              {body}
            </article>
          ))}
        </div>
        <div className="progress" aria-hidden="true">
          <i />
        </div>
      </div>
    </section>
  );
}
export default function Home() {
  const root = useRef(null);
  useHomeMotion(root);
  const { isAuthenticated, loading } = useAuth();
  const signedIn = isAuthenticated || loading;
  const join = (label) => (
    <Link className="btn-primary" to={signedIn ? '/dashboard' : '/register'}>
      {signedIn ? 'Open Swish' : label}
    </Link>
  );
  return (
    <div className="home" id="top" ref={root}>
      {!window.location.hash && (
        <div className="curtain" aria-hidden="true">
          <small>Loading Swish</small>
          <b />
        </div>
      )}
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <header>
        <a className="brand-logo-text" href="#top">
          SWISH
        </a>
        <nav>
          <a href="#how">How it works</a>
          <a href="#safe">Safety</a>
          {!signedIn && <Link to="/login">Log in</Link>}
          {join('Join')}
        </nav>
      </header>
      <main id="main-content">
        <section className="intro">
          <h1 aria-label="Swish">
            {[...'SWISH'].map((letter, i) => (
              <span key={i} style={{ '--i': i }}>
                <i>{letter}</i>
              </span>
            ))}
          </h1>
          <h2>Connect. Create. Share.</h2>
          <p>
            A private photo network for your campus. Only verified students get in, so every post
            comes from someone you could meet at lunch.
          </p>
          <div className="actions">
            {join('Join with your campus email')}
            <a className="btn-outline" href="#how">
              See how it works ↓
            </a>
          </div>
        </section>
        <Walkthrough />
        <Ticker />
        <section id="safe">
          <h2>
            Private
            <br />
            by design
          </h2>
          <p>Hover or tap a card for details.</p>
          <div className="safety-grid">
            <SafetyCard title="Campus verified" hint="Campus email or invite code">
              Verify your email with a one-time code. Your campus chooses which email domains and
              invite codes can join.
            </SafetyCard>
            <SafetyCard title="New sign-ins" hint="Confirm by email">
              When you sign in on a new device, Swish may ask you to approve the login from your
              inbox.
            </SafetyCard>
            <SafetyCard title="Your profile" hint="You choose what to share">
              Students can see your name, photo and bio. Your email and phone stay off your public
              profile.
            </SafetyCard>
            <SafetyCard title="Moderated" hint="Report a post">
              Report a post from your feed. Campus admins can review the reason and remove the post.
            </SafetyCard>
          </div>
        </section>
        <section className="closing">
          <h2>
            Your
            <br />
            campus,
            <br />
            on Swish.
          </h2>
          <div className="actions">
            {join('Create your account')}
            {!signedIn && (
              <Link to="/login" className="btn-outline">
                Log in
              </Link>
            )}
          </div>
        </section>
      </main>
      <footer>
        <small>Swish · Connect. Create. Share.</small>
        <a href="#top">Back to top ↑</a>
      </footer>
    </div>
  );
}
