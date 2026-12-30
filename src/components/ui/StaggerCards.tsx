import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import './StaggerCards.css';

/**
 * A staggered stack of notched (clip-path) cards, one idea on each.
 *
 * Ported from the shadcn/Tailwind "stagger testimonials" recipe to this
 * project's conventions: hand-written CSS, no Tailwind tokens. The centre card
 * is inked black, the cards behind it sit at slight rotations and come
 * forward when clicked or when the arrows are used.
 */

export interface StackCard {
  text: string;
  name: string;
  note: string;
}

interface StaggerCardsProps {
  cards: StackCard[];
  /** What one card is, for the arrows and for screen readers: "role". */
  noun: string;
}

/** 50px corner cut at 45° → hypotenuse of 50√2. */
const NOTCH = 50;
const NOTCH_DIAGONAL = Math.sqrt(NOTCH * NOTCH * 2);

interface CardProps {
  position: number;
  card: StackCard;
  handleMove: (steps: number) => void;
  cardSize: number;
}

/**
 * The card mark is the Onboad logo plus the wordmark: no photographs of people,
 * so the stack reads as one brand across every card.
 */
const BrandMark: React.FC = () => (
  <span className="stg-brand">
    <img src="/logo.jpg" alt="" className="stg-brand-logo" />
    <span className="stg-brand-name">Onboad</span>
  </span>
);

const Card: React.FC<CardProps> = ({ position, card, handleMove, cardSize }) => {
  const isCenter = position === 0;

  return (
    <article
      role="button"
      tabIndex={0}
      aria-label={`${card.name}. ${card.text}`}
      onClick={() => handleMove(position)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          handleMove(position);
        }
      }}
      className={`stg-card ${isCenter ? 'is-center' : ''}`}
      style={{
        width: cardSize,
        height: cardSize,
        clipPath: `polygon(${NOTCH}px 0%, calc(100% - ${NOTCH}px) 0%, 100% ${NOTCH}px, 100% 100%, calc(100% - ${NOTCH}px) 100%, ${NOTCH}px 100%, 0 100%, 0 0)`,
        transform: `
          translate(-50%, -50%)
          translateX(${(cardSize / 1.5) * position}px)
          translateY(${isCenter ? -65 : position % 2 ? 15 : -15}px)
          rotate(${isCenter ? 0 : position % 2 ? 2.5 : -2.5}deg)
        `,
        boxShadow: isCenter ? '0 8px 0 4px rgba(10, 10, 11, 0.16)' : '0 0 0 0 transparent',
      }}
    >
      <span
        className="stg-notch-line"
        aria-hidden
        style={{ right: -2, top: NOTCH - 2, width: NOTCH_DIAGONAL, height: 2 }}
      />

      <BrandMark />

      <p className="stg-quote">{card.text}</p>

      <p className="stg-by">
        {card.name}
        <span>{card.note}</span>
      </p>
    </article>
  );
};

const StaggerCards: React.FC<StaggerCardsProps> = ({ cards, noun }) => {
  const [cardSize, setCardSize] = useState(365);
  const [items, setItems] = useState<Array<StackCard & { tempId: number }>>(() =>
    cards.map((card, index) => ({ ...card, tempId: index }))
  );

  useEffect(() => {
    setItems(cards.map((card, index) => ({ ...card, tempId: index })));
  }, [cards]);

  useEffect(() => {
    const updateSize = () => {
      const { matches } = window.matchMedia('(min-width: 640px)');
      setCardSize(matches ? 365 : 310);
    };

    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  const handleMove = (steps: number) => {
    const next = [...items];
    if (steps > 0) {
      for (let i = steps; i > 0; i--) {
        const item = next.shift();
        if (!item) return;
        next.push({ ...item, tempId: Math.random() });
      }
    } else {
      for (let i = steps; i < 0; i++) {
        const item = next.pop();
        if (!item) return;
        next.unshift({ ...item, tempId: Math.random() });
      }
    }
    setItems(next);
  };

  return (
    <div className="stg-stage">
      {items.map((item, index) => {
        const position = index - Math.floor(items.length / 2);
        return (
          <Card
            key={item.tempId}
            card={item}
            handleMove={handleMove}
            position={position}
            cardSize={cardSize}
          />
        );
      })}

      {items.length > 1 && (
        <div className="stg-controls">
          <button
            type="button"
            className="stg-arrow"
            onClick={() => handleMove(-1)}
            aria-label={`Previous ${noun}`}
          >
            <ChevronLeft size={22} />
          </button>
          <button
            type="button"
            className="stg-arrow"
            onClick={() => handleMove(1)}
            aria-label={`Next ${noun}`}
          >
            <ChevronRight size={22} />
          </button>
        </div>
      )}
    </div>
  );
};

export default StaggerCards;
