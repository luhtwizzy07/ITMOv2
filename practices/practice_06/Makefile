.PHONY: install test run verify experiment judge

install:
	@$(MAKE) -s -C lab install

test:
	@$(MAKE) -s -C lab test

run:
	@$(MAKE) -s -C lab run

verify:
	PYTHONDONTWRITEBYTECODE=1 python3 lab/verify.py

experiment:
	PYTHONDONTWRITEBYTECODE=1 python3 lab/verify.py --llm

judge:
	PYTHONDONTWRITEBYTECODE=1 python3 lab/judge_experiment.py
