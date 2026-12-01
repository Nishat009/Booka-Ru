import React from 'react';
import { useHistory } from 'react-router';
import './Book.css';
import BookCover from './BookCover';
import { useSettings } from '../../settings';

const Book = ({ book, badge }) => {
    const history = useHistory();
    const { money, t } = useSettings();

    return (
        <article className="book-card">
                <div className="book-cover" data-title={book.name}>
                {badge && <span className="book-badge">{badge}</span>}
                <BookCover book={book} />
            </div>
            <div className="book-card-info">
                <p className="book-genre">{book.genre || 'Fiction'} <span>·</span> {book.language || 'English'}</p>
                <h3>{book.name}</h3>
                <p className="book-author">{t('book.by', { author: book.author || t('book.unknownAuthor') })}</p>
                <div className="book-card-footer">
                    <span className="book-price">{money(book.price)}</span>
                    <button type="button" onClick={() => history.push(`/checkOut/${book._id}`)} aria-label={`Buy ${book.name}`}>{t('book.buy')} <span aria-hidden="true">→</span></button>
                </div>
            </div>
        </article>
    );
};

export default Book;

