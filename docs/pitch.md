# Pitch

Batchready is a paid rehearsal for the YC-style interview: a live video call with an AI partner, a live score against funded YC startups, and a verdict with three improvements.

Not affiliated with Y Combinator.

## Problem

Y Combinator accepts about 1 percent of applicants. Founders who get the call have roughly ten minutes, and most of them have never been interviewed by someone who will interrupt a vague answer. Friends are kind. A generic chatbot does not run a timed video interview, and it does not show which funded companies the pitch sounds like.

The same waste shows up one step earlier. Accelerator and university-incubator staff sit through pitches a sharp partner would redirect after the second answer. They need a common pre-screen, not another office hour.

## Who pays

Founders pay per interview, about EUR 19. One serious rehearsal is cheap next to a missed batch.

Accelerators and university incubators license it to pre-screen applicants. A program such as WU Ignite can put every applicant through the same ten-minute interview and read the verdict, the three improvements, and the similar funded companies before staff spend an hour. That license is the sale, not a customer we already have.

Corporate venture programs are the same buyer: internal founders, and startups the team might back. They get a scorecard with quotes, not a recording someone has to rewatch.

## Why now

Video agents became good enough in 2026 to hold this format: short turns, a push on vague answers, and a camera the founder can show a product to. Text practice never tested the thing that actually happens in the room. Mazed runs the call. Grok scores it live with grok-4.20 non-reasoning, writes the final verdict with grok-4.7, and reads camera snapshots when the founder shows the work.

## Moat

The rubric is anchored to what got funded. Each score pass searches the public yc-oss dataset of funded YC startups with tf-idf, then asks Grok which of those candidates are actually close. Improvements can cite one of them. Anyone can download the company list. The part that compounds is the interview transcripts dataset: every interview is saved, including the transcript, what the camera showed, the scores, the verdict, and the funded companies it resembled. It starts at hackathon scale and grows with use.

## Go to market

Start in Vienna. The product was built at the Grok Build Hackathon Vienna on 18 Dec 2026 for the Mazed challenge, and the first buyers to approach are local.

- WU, including a program like WU Ignite, for founders already inside a structured track
- TU Wien, where founders can put a prototype on camera, which is the part a text tool misses
- INiTS, a small high-tech cohort and a clean pre-screen pilot
- aws (Austria Wirtschaftsservice) accelerators, which already filter a national pre-seed and seed pipeline

Win one program license. Use the next cohort to check whether founders changed the pitch after the three improvements. Keep self-serve at about EUR 19 open the whole time, so a single founder can pay without a procurement cycle.

## Risks and honest limits

We only see accepted companies. The yc-oss data is startups YC funded, not startups YC rejected. Batchready measures resemblance to what got funded. It does not measure acceptance probability, and we will not sell it as if it did.

Other limits, same standard:

- Scores can be wrong. They are harsh by design, and they must quote the founder, but a fluent weak answer can still outscore a strong clumsy one.
- Vision ignores faces, rooms, and anything that is not clearly the startup. A subtle demo may not register. That is intentional.
- The partner follows a fixed brief. It is not a YC group partner, it does not know this batch's taste, and it is not affiliated with Y Combinator.
- The paid call depends on Mazed, the network, and model latency. Typed practice mode is an honest fallback, not the same product.
- About EUR 19 only works because the verdict is automatic. Adding human review would break the price.

## Summary

Founders get one short interview and almost no realistic way to practice it.
Batchready sells that rehearsal at about EUR 19 and licenses the same scorecard to accelerators.
We measure resemblance to funded companies, not acceptance probability.
