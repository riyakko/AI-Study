import test from 'node:test';
import assert from 'node:assert/strict';
import { detectCourseMeta, containsCourseCode, isAdminText, isAdminQuestion, cleanBlocks } from '../src/services/contentFilter.js';
import { toBlocks } from '../src/services/textUtils.js';

test('detectCourseMeta identifies real course codes and ignores technical identifiers', () => {
  const meta = detectCourseMeta({
    filename: 'CS101_Cryptography.pdf',
    text: [
      'CS 101: Cryptography Basics',
      'SHA256 is a cryptographic hash function.',
      'AES256 encrypts sensitive blocks.',
      'UTF16 encodes Unicode text.',
      'ES2022 adds modern JavaScript features.',
    ].join('\n'),
  });
  assert.ok(meta.codes.includes('CS101'));
  assert.equal(meta.codes.includes('SHA256'), false);
  assert.equal(meta.codes.includes('AES256'), false);
  assert.equal(meta.codes.includes('UTF16'), false);
  assert.equal(meta.codes.includes('ES2022'), false);
});

test('containsCourseCode respects word boundaries', () => {
  const meta = { codes: ['CS101'], titles: [] };
  assert.equal(containsCourseCode('Welcome to CS 101.', meta), true);
  assert.equal(containsCourseCode('Optics 101 covers lenses and mirrors.', meta), false);
});

test('isAdminText and isAdminQuestion filter syllabus, emails, and learning objectives', () => {
  const meta = { codes: ['BIO201'], titles: ['cell biology'] };
  assert.equal(isAdminText('Instructor: Dr. Jane Doe', meta), true);
  assert.equal(isAdminText('Contact jane@uni.edu during office hours.', meta), true);
  assert.equal(isAdminText('Explain how ATP is produced in mitochondria.', meta), true);
  assert.equal(isAdminText('Mitochondria synthesize ATP through oxidative phosphorylation.', meta), false);

  assert.equal(
    isAdminQuestion({ question: 'What is the course code for this class?', options: ['BIO201', 'CS101'], answerIndex: 0 }, meta),
    true,
  );
  assert.equal(
    isAdminQuestion({ question: 'Which organelle synthesizes ATP?', options: ['Mitochondria', 'Ribosome'], answerIndex: 0 }, meta),
    false,
  );
});

test('cleanBlocks removes Agenda/References sections while keeping study content', () => {
  const text = `# Agenda\n- Welcome\n\n# Photosynthesis\nChloroplasts capture light energy to convert water and carbon dioxide into glucose.\n\n# References\n- Textbook chapter 4`;
  const { blocks } = cleanBlocks(toBlocks(text), { codes: [], titles: [] });
  assert.ok(blocks.some((b) => b.type === 'heading' && b.text === 'Photosynthesis'));
  assert.equal(blocks.some((b) => b.type === 'heading' && b.text === 'Agenda'), false);
  assert.equal(blocks.some((b) => b.type === 'heading' && b.text === 'References'), false);
});
