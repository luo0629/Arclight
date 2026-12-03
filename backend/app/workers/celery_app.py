from celery import Celery

from app.core.config import get_settings

settings = get_settings()
celery_app = Celery("verso", broker=settings.redis_url, include=["app.workers.tasks"])
celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    task_ignore_result=True,
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    worker_prefetch_multiplier=1,
    task_default_queue="workflow",
    task_routes={
        "verso.execute_generation": {"queue": "generation.interactive"},
        "verso.execute_preview": {"queue": "generation.batch"},
        "verso.execute_render": {"queue": "generation.batch"},
        "verso.dispatch_outbox": {"queue": "scheduler.control"},
        "verso.coordinate_production": {"queue": "scheduler.control"},
        "verso.recover_generation": {"queue": "generation.recovery"},
        "verso.import_generation_candidates": {"queue": "generation.recovery"},
    },
    broker_transport_options={"visibility_timeout": 7200},
    broker_connection_retry_on_startup=True,
    beat_schedule={"dispatch-outbox": {"task": "verso.dispatch_outbox", "schedule": 3.0}},
)
