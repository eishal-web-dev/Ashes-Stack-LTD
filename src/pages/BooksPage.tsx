import { ArrowUpRight, BookOpen } from 'lucide-react';
import Nav from '../components/Nav';
import Footer from '../components/Footer';
import { useSEO } from '../useSEO';
import './BooksPage.css';

const books = [
  {
    id: 'gravity',
    title: 'Gravity Never Owned Me',
    subtitle: 'The Journey of a Young Tech Founder',
    language: 'English',
    platform: 'Amazon',
    links: [
      { label: 'Read on Kindle', href: 'https://www.amazon.com/dp/B0HVMTB6QW' },
      { label: 'Buy paperback', href: 'https://www.amazon.com/dp/B0HW7NZ2X9' },
    ],
  },
  {
    id: 'lauh',
    title: 'لوحِ',
    language: 'Urdu',
    platform: 'Wattpad',
    links: [{ label: 'Read on Wattpad', href: 'https://www.wattpad.com/story/378445543-%D9%84%D9%88%D8%AD%D9%90' }],
  },
  {
    id: 'asr',
    title: 'عصر کی قسم',
    language: 'Urdu',
    platform: 'Wattpad',
    links: [{ label: 'Read on Wattpad', href: 'https://www.wattpad.com/story/379473989-%D8%B9%D8%B5%D8%B1-%DA%A9%DB%8C-%D9%82%D8%B3%D9%85' }],
  },
];

export default function BooksPage() {
  useSEO({
    title: 'Books & Publications by Eishal | Ashes Stack',
    description: 'Explore books and Urdu writing by Eishal, founder of Ashes Stack, including Gravity Never Owned Me and her publications on Wattpad.',
    path: '/books',
  });

  return <><Nav/><main className="ashes-books" id="top">
    <header className="ashes-books-heading">
      <p className="kicker">EISHAL · AUTHOR & FOUNDER</p>
      <h1>Books &amp;<br/><span>Publications.</span></h1>
      <p className="ashes-books-intro">Explore Eishal’s writing, from her journey as a young technology founder to her Urdu publications.</p>
    </header>
    <div className="ashes-books-grid" aria-label="Books by Eishal">
      {books.map(book => <article key={book.id} className={'ashes-book ashes-book-' + book.id}>
        <div className="ashes-book-art" aria-hidden="true">
          <BookOpen size={26} strokeWidth={1}/>
          <div>
            <strong lang={book.language === 'Urdu' ? 'ur' : 'en'} dir={book.language === 'Urdu' ? 'rtl' : 'ltr'}>{book.title}</strong>
            {book.subtitle && <small>{book.subtitle}</small>}
          </div>
          <span>EISHAL</span>
        </div>
        <div className="ashes-book-info">
          <p className="ashes-book-meta">{book.language} · {book.platform}</p>
          <h2 lang={book.language === 'Urdu' ? 'ur' : 'en'} dir={book.language === 'Urdu' ? 'rtl' : 'ltr'}>{book.title}</h2>
          {book.subtitle && <p className="ashes-book-subtitle">{book.subtitle}</p>}
          <p className="ashes-book-author">By Eishal</p>
          <div className="ashes-book-links">
            {book.links.map(link => <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}<ArrowUpRight size={17} aria-hidden="true"/></a>)}
          </div>
        </div>
      </article>)}
    </div>
  </main><Footer/></>;
}
