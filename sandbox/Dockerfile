FROM node:24-bookworm

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
     python3 python3-pip \
     gcc g++ \
     golang \
     rustc cargo \
     openjdk-17-jdk-headless \
     sqlite3 \
  && npm install --global typescript ts-node \
  && apt-get clean \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /vercel/sandbox

# The sandbox runner writes source files here at request time.
USER 1000
