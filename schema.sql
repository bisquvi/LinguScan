CREATE TABLE translation_cache (
	id SERIAL NOT NULL, 
	source_text VARCHAR NOT NULL, 
	source_lang VARCHAR(10) NOT NULL, 
	target_lang VARCHAR(10) NOT NULL, 
	provider VARCHAR(50) NOT NULL, 
	translation TEXT NOT NULL, 
	meaning TEXT, 
	example TEXT, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_translation_lookup UNIQUE (source_text, source_lang, target_lang, provider)
);

CREATE TABLE users (
	id SERIAL NOT NULL, 
	username VARCHAR, 
	password VARCHAR, 
	token VARCHAR, 
	PRIMARY KEY (id)
);

CREATE TABLE decks (
	id SERIAL NOT NULL, 
	name VARCHAR, 
	share_id VARCHAR, 
	owner_id INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(owner_id) REFERENCES users (id)
);

CREATE TABLE sentence_decks (
	id SERIAL NOT NULL, 
	name VARCHAR, 
	owner_id INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(owner_id) REFERENCES users (id)
);

CREATE TABLE user_settings (
	id SERIAL NOT NULL, 
	user_id INTEGER, 
	translation_provider VARCHAR(50), 
	PRIMARY KEY (id), 
	UNIQUE (user_id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE TABLE cards (
	id SERIAL NOT NULL, 
	deck_id INTEGER, 
	front TEXT NOT NULL, 
	back TEXT NOT NULL, 
	context TEXT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(deck_id) REFERENCES decks (id)
);

CREATE TABLE quiz_sessions (
	id SERIAL NOT NULL, 
	deck_id INTEGER, 
	user_id INTEGER, 
	quiz_type VARCHAR, 
	started_at TIMESTAMP WITHOUT TIME ZONE, 
	finished_at TIMESTAMP WITHOUT TIME ZONE, 
	total_cards INTEGER, 
	correct_answers INTEGER, 
	wrong_answers INTEGER, 
	accuracy FLOAT, 
	PRIMARY KEY (id), 
	FOREIGN KEY(deck_id) REFERENCES decks (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE TABLE sentence_cards (
	id SERIAL NOT NULL, 
	deck_id INTEGER, 
	front TEXT NOT NULL, 
	back TEXT NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(deck_id) REFERENCES sentence_decks (id)
);

CREATE TABLE progress (
	id SERIAL NOT NULL, 
	card_id INTEGER, 
	interval INTEGER, 
	repetitions INTEGER, 
	ease_factor FLOAT, 
	next_review TIMESTAMP WITHOUT TIME ZONE, 
	last_review TIMESTAMP WITHOUT TIME ZONE, 
	total_reviews INTEGER, 
	correct_reviews INTEGER, 
	wrong_reviews INTEGER, 
	success_rate FLOAT, 
	difficulty_score FLOAT, 
	level cardlevel, 
	PRIMARY KEY (id), 
	UNIQUE (card_id), 
	FOREIGN KEY(card_id) REFERENCES cards (id)
);

CREATE TABLE quiz_results (
	id SERIAL NOT NULL, 
	session_id INTEGER, 
	card_id INTEGER, 
	is_correct INTEGER, 
	rating VARCHAR, 
	PRIMARY KEY (id), 
	FOREIGN KEY(session_id) REFERENCES quiz_sessions (id), 
	FOREIGN KEY(card_id) REFERENCES cards (id)
);

