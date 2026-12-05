import json
import os
import re
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional

from google import genai
from google.genai import types
from sqlalchemy import func, text

from app.config import settings
from app.database import SessionLocal
from app.models import APMCMarket, KarnatakaPincode, MandiPrice
from app.services.geo import (
    compute_distance_km,
    get_market_distances_by_pincode,
    get_pincode_coordinates,
    lookup_market_distance,
)


def get_nearest_apmcs(pincode: str, limit: int = 5) -> List[Dict[str, Any]]:
    """
    Get the nearest APMC markets to a given 6-digit Karnataka pincode, ordered by distance in km.
    """
    db = SessionLocal()
    try:
        pin = db.query(KarnatakaPincode).filter(KarnatakaPincode.pincode == pincode).first()
        if not pin:
            pin = db.query(KarnatakaPincode).filter(KarnatakaPincode.pincode == "563116").first()
        if not pin:
            return []

        lat, lon = pin.latitude, pin.longitude
        query = text("""
            SELECT market_id, market_name, district_name, pincode, latitude, longitude,
                   ST_Distance(geom::geography, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography) / 1000.0 AS distance_km
            FROM apmc_markets
            ORDER BY distance_km ASC
            LIMIT :limit;
        """)
        results = db.execute(query, {"lon": lon, "lat": lat, "limit": limit}).fetchall()
        markets = []
        for r in results:
            markets.append({
                "market_id": r[0],
                "market_name": r[1],
                "district_name": r[2],
                "pincode": r[3],
                "latitude": r[4],
                "longitude": r[5],
                "distance_km": round(float(r[6]), 2) if r[6] is not None else 0.0,
            })
        return markets
    finally:
        db.close()


def get_commodity_prices(
    commodity: str,
    market_names: List[str],
    days: int = 7,
    pincode: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """
    Get historical prices for a commodity across specified APMC market names for the last N days.
    When pincode is provided, computes distance_km from that pincode to each APMC market.
    """
    db = SessionLocal()
    try:
        clean_comm = commodity.strip()
        exact_exists = db.query(MandiPrice.id).filter(
            func.lower(MandiPrice.commodity) == clean_comm.lower()
        ).first()
        comm_filter = (
            func.lower(MandiPrice.commodity) == clean_comm.lower()
            if exact_exists
            else MandiPrice.commodity.ilike(f"%{clean_comm}%")
        )

        max_date = db.query(func.max(MandiPrice.arrival_date)).filter(comm_filter).scalar()
        if not max_date:
            max_date = date.today()

        start_date = max_date - timedelta(days=days - 1)

        query = db.query(MandiPrice).filter(
            comm_filter,
            MandiPrice.arrival_date >= start_date,
            MandiPrice.arrival_date <= max_date,
        )
        if market_names:
            query = query.filter(MandiPrice.market_name.in_(market_names))

        prices = query.order_by(MandiPrice.arrival_date.desc(), MandiPrice.market_name).all()

        distances: Dict[str, float] = {}
        if pincode:
            found_markets = list({p.market_name for p in prices if p.market_name})
            distances = get_market_distances_by_pincode(db, pincode, market_names=found_markets or market_names)

        result_list = []
        for p in prices:
            dist_km = lookup_market_distance(distances, p.market_name) if distances else None
            result_list.append({
                "arrival_date": p.arrival_date.isoformat() if p.arrival_date else str(max_date),
                "market_name": p.market_name,
                "district": p.district,
                "distance_km": dist_km,
                "commodity": p.commodity,
                "variety": p.variety,
                "grade": p.grade,
                "min_price": float(p.min_price) if p.min_price is not None else None,
                "max_price": float(p.max_price) if p.max_price is not None else None,
                "modal_price": float(p.modal_price) if p.modal_price is not None else None,
            })
        return result_list
    finally:
        db.close()


def get_price_range_and_comparison(commodity: str, pincode: str, days: int = 60) -> Dict[str, Any]:
    """
    Get price range, highest and lowest price records, and nearest-to-farthest APMC prices for a commodity over the last N days (e.g. 60 days).
    """
    db = SessionLocal()
    try:
        coords = (
            get_pincode_coordinates(db, pincode)
            or get_pincode_coordinates(db, "563116")
            or (13.1388, 78.1304)
        )
        lat, lon = coords

        clean_comm = commodity.strip()
        exact_exists = db.query(MandiPrice.id).filter(
            func.lower(MandiPrice.commodity) == clean_comm.lower()
        ).first()
        comm_filter = (
            func.lower(MandiPrice.commodity) == clean_comm.lower()
            if exact_exists
            else MandiPrice.commodity.ilike(f"%{clean_comm}%")
        )

        max_date = db.query(func.max(MandiPrice.arrival_date)).filter(comm_filter).scalar()
        if not max_date:
            max_date = date.today()

        start_date = max_date - timedelta(days=days - 1)

        exact_commodities = [clean_comm.lower()] if exact_exists else []
        like_patterns = [] if exact_exists else [f"%{clean_comm}%"]

        query = text("""
            SELECT m.market_id, m.market_name, m.district_name, m.latitude, m.longitude,
                   p.id, p.arrival_date, p.state, p.district, p.commodity, p.variety, p.grade,
                   p.min_price, p.max_price, p.modal_price,
                   ST_Distance(
                       COALESCE(m.geom, ST_SetSRID(ST_MakePoint(m.longitude, m.latitude), 4326)::geography),
                       ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography
                   ) / 1000.0 AS distance_km
            FROM apmc_markets m
            JOIN mandi_prices p ON p.market_name = m.market_name
            WHERE (
                LOWER(p.commodity) = ANY(CAST(:exact_commodities AS TEXT[]))
                OR p.commodity ILIKE ANY(CAST(:like_patterns AS TEXT[]))
            )
              AND p.arrival_date >= :start_date
              AND p.arrival_date <= :max_date
            ORDER BY distance_km ASC, p.arrival_date DESC;
        """)
        results = db.execute(query, {
            "lon": lon,
            "lat": lat,
            "exact_commodities": exact_commodities,
            "like_patterns": like_patterns,
            "start_date": start_date,
            "max_date": max_date,
        }).fetchall()

        prices_items = []
        highest_record = None
        lowest_record = None
        max_price_val = -float("inf")
        min_price_val = float("inf")

        for r in results:
            (
                market_id,
                market_name,
                district_name,
                m_lat,
                m_lon,
                p_id,
                arr_date,
                state,
                dist,
                comm,
                variety,
                grade,
                min_p,
                max_p,
                modal_p,
                dist_km,
            ) = r
            computed_dist = (
                round(float(dist_km), 2)
                if dist_km is not None
                else (compute_distance_km(lat, lon, m_lat, m_lon) or 0.0)
            )
            price_val = modal_p if modal_p is not None else (max_p if max_p is not None else min_p)

            item = {
                "market_id": market_id,
                "market_name": market_name,
                "district_name": district_name,
                "distance_km": computed_dist,
                "commodity": comm,
                "variety": variety,
                "grade": grade,
                "min_price": float(min_p) if min_p is not None else None,
                "max_price": float(max_p) if max_p is not None else None,
                "modal_price": float(modal_p) if modal_p is not None else None,
                "arrival_date": arr_date.isoformat() if isinstance(arr_date, (date, datetime)) else str(arr_date),
            }
            prices_items.append(item)

            if price_val is not None:
                if price_val > max_price_val:
                    max_price_val = price_val
                    highest_record = {
                        "market_name": market_name,
                        "district_name": district_name,
                        "price": float(price_val),
                        "arrival_date": item["arrival_date"],
                        "variety": variety,
                    }
                if price_val < min_price_val:
                    min_price_val = price_val
                    lowest_record = {
                        "market_name": market_name,
                        "district_name": district_name,
                        "price": float(price_val),
                        "arrival_date": item["arrival_date"],
                        "variety": variety,
                    }

        result_payload = {
            "commodity": commodity,
            "pincode": pincode,
            "prices": prices_items,
            "highest_price": highest_record,
            "lowest_price": lowest_record,
        }
        if not prices_items:
            result_payload["status"] = "unavailable"
            result_payload["message"] = (
                f"Price data for '{commodity}' is currently unavailable in the system for the requested date range and location."
            )
        return result_payload
    finally:
        db.close()


def list_available_commodities(pincode: str, days: int = 1) -> List[str]:
    """
    List all available commodities at the nearest APMC market for a given pincode.
    """
    db = SessionLocal()
    try:
        pin = db.query(KarnatakaPincode).filter(KarnatakaPincode.pincode == pincode).first()
        if not pin:
            pin = db.query(KarnatakaPincode).filter(KarnatakaPincode.pincode == "563116").first()
        if not pin:
            return []

        lat, lon = pin.latitude, pin.longitude
        nearest_market = db.execute(text("""
            SELECT market_name FROM apmc_markets
            ORDER BY ST_Distance(geom::geography, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography) ASC
            LIMIT 1;
        """), {"lon": lon, "lat": lat}).scalar()

        if not nearest_market:
            return []

        max_date = db.query(func.max(MandiPrice.arrival_date)).filter(
            MandiPrice.market_name == nearest_market
        ).scalar()
        if not max_date:
            return []

        start_date = max_date - timedelta(days=days - 1)
        comms = db.query(MandiPrice.commodity).filter(
            MandiPrice.market_name == nearest_market,
            MandiPrice.arrival_date >= start_date,
        ).distinct().all()

        return sorted([c[0] for c in comms if c[0]])
    finally:
        db.close()


def _enrich_response_distances(parsed_data: Any, user_pincode: Optional[str]) -> Any:
    """Populate missing distance_km values on multi-APMC price rows from user_pincode."""
    if not isinstance(parsed_data, dict) or not user_pincode:
        return parsed_data

    prices = parsed_data.get("prices")
    if not isinstance(prices, list) or not prices:
        return parsed_data

    needs_enrichment = any(
        isinstance(item, dict)
        and item.get("market_name")
        and item.get("distance_km") in (None, "")
        for item in prices
    )
    if not needs_enrichment:
        return parsed_data

    db = SessionLocal()
    try:
        pin_coords = get_pincode_coordinates(db, user_pincode)
        market_names = [
            item["market_name"]
            for item in prices
            if isinstance(item, dict) and item.get("market_name")
        ]
        distances = get_market_distances_by_pincode(db, user_pincode, market_names=market_names)

        for item in prices:
            if not isinstance(item, dict):
                continue
            if item.get("distance_km") not in (None, ""):
                continue
            m_name = item.get("market_name")
            dist_km = lookup_market_distance(distances, m_name) if m_name else None
            if dist_km is None and pin_coords and item.get("latitude") is not None and item.get("longitude") is not None:
                dist_km = compute_distance_km(
                    pin_coords[0],
                    pin_coords[1],
                    item.get("latitude"),
                    item.get("longitude"),
                )
            if dist_km is not None:
                item["distance_km"] = dist_km
    finally:
        db.close()

    return parsed_data


def run_agent_query(query_text: str, language: str = "en", user_pincode: str = "563116", history: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
    api_key = settings.GEMINI_API_KEY
    if not api_key:
        return {
            "language": language,
            "summary_text": f"Gemini API key is not configured. Received query: '{query_text}' for pincode {user_pincode}.",
            "display_type": "range_card",
            "data": {"query": query_text, "pincode": user_pincode},
        }

    client = genai.Client(api_key=api_key)
    model_name = getattr(settings, "GEMINI_MODEL", "gemini-3.5-flash-lite")

    # Sanitize and slice history to the last 8 messages (history[-8:])
    raw_history = history or []
    clean_history = []
    for item in raw_history:
        role = item.get("role", "user")
        if role == "assistant":
            role = "model"
        elif role not in ("user", "model"):
            role = "user"

        # Keep only concise text turns, stripping raw data blobs
        content = item.get("content") or item.get("text") or item.get("summary_text") or item.get("query") or ""
        if isinstance(content, dict):
            content = content.get("summary_text") or content.get("text") or content.get("message") or ""
        elif not isinstance(content, str):
            content = str(content)

        clean_history.append({"role": role, "content": content})

    sliced_history = clean_history[-8:]

    user_turns_count = sum(1 for h in sliced_history if h.get("role") == "user")
    total_messages_count = len(sliced_history)
    prototype_reached = (user_turns_count >= 4) or (total_messages_count >= 8)

    prototype_instruction = ""
    if prototype_reached:
        prototype_instruction = (
            "\nCRITICAL NOTICE: User conversation turns have reached 4 (or 8 messages total). "
            "You MUST include a clear prototype notice in your 'summary_text' stating that the application is currently in pilot/prototype mode "
            "and asking the user to start a fresh conversation to continue."
        )

    system_instruction = f"""
You are an expert AI agricultural market intelligence assistant for Karnataka APMC Mandi prices in a multi-turn conversation.
The user is asking a question in language: '{language}' (supported codes: 'en', 'kn', 'te', 'ta', 'hi', 'ml' or 'en-IN', 'kn-IN', 'te-IN', 'ta-IN', 'hi-IN', 'ml-IN').
User's pincode is '{user_pincode}'.
You have access to 4 PostGIS database tools:
1. get_nearest_apmcs(pincode, limit)
2. get_commodity_prices(commodity, market_names, days, pincode)
3. get_price_range_and_comparison(commodity, pincode, days)
4. list_available_commodities(pincode, days)

You can answer follow-up requests (such as "add date to the table", "filter by market", "show as a chart", or comparing commodities) using either previous conversation context or fresh tool calls as needed.
Use these tools to fetch accurate real database records. Never hallucinate prices, dates, or distances. Always pass `pincode="{user_pincode}"` when calling `get_commodity_prices` and preserve `distance_km` for each market in `data.prices`.
Empty-data rule: If any database tool returns 0 rows (an empty list, empty `prices`, or `status: "unavailable"`), state clearly in `summary_text` that price data is currently unavailable in the system for that date or mandi (as synced data may still be updating). NEVER claim that a mandi "did not report prices" or had no arrivals.
Strict script rule: "summary_text" MUST strictly use the native script of the requested language (Kannada script for `kn`, Telugu script for `te`, Tamil script for `ta`, Devanagari/Hindi script for `hi`, Malayalam script for `ml`, English/Latin for `en`) and must NEVER mix in another language's script.
When writing `summary_text` in `kn`, `te`, `ta`, `hi`, or `ml`, always use the standard, correctly spelled local-language name for the commodity returned by the database tools (e.g., ಬದನೆಕಾಯಿ for Brinjal in Kannada). Never copy phonetic misspellings from the user's transcript into `summary_text`, and do not append English parentheticals like `(Brinjal)`—keep the sentence natural and readable in the target language.
{prototype_instruction}
Respond ONLY with a valid JSON object (no markdown fences or extra text) containing:
- "language": string ('en', 'kn', 'te', 'ta', 'hi', or 'ml')
- "summary_text": string summarizing the answer in the requested language ('en', 'kn', 'te', 'ta', 'hi', or 'ml')
- "display_type": string, exactly one of: "line_chart", "comparison_table", or "range_card"
- "data": dictionary containing structured payload for the frontend (e.g. prices list, highest/lowest price records, commodity, pincode, etc.)
"""

    tools_list = [
        get_nearest_apmcs,
        get_commodity_prices,
        get_price_range_and_comparison,
        list_available_commodities,
    ]

    contents = []
    for h in sliced_history:
        contents.append(
            types.Content(
                role=h["role"],
                parts=[types.Part.from_text(text=h["content"])]
            )
        )
    contents.append(
        types.Content(
            role="user",
            parts=[types.Part.from_text(text=query_text)]
        )
    )

    tool_map = {
        "get_nearest_apmcs": get_nearest_apmcs,
        "get_commodity_prices": get_commodity_prices,
        "get_price_range_and_comparison": get_price_range_and_comparison,
        "list_available_commodities": list_available_commodities,
    }

    try:
        for _ in range(5):
            response = client.models.generate_content(
                model=model_name,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    tools=tools_list,
                    temperature=0.2,
                ),
            )

            if response.function_calls:
                if response.candidates and response.candidates[0].content:
                    contents.append(response.candidates[0].content)

                response_parts = []
                for fc in response.function_calls:
                    func_name = fc.name
                    func_args = dict(fc.args or {})
                    if func_name == "get_commodity_prices" and not func_args.get("pincode") and user_pincode:
                        func_args["pincode"] = user_pincode
                    if func_name in tool_map:
                        try:
                            res = tool_map[func_name](**func_args)
                        except Exception as e:
                            res = {"error": str(e)}
                    else:
                        res = {"error": f"Unknown function {func_name}"}

                    if (isinstance(res, list) and len(res) == 0) or (
                        isinstance(res, dict) and "prices" in res and not res["prices"]
                    ):
                        func_response_payload = {
                            "result": res,
                            "status": "unavailable",
                            "message": (
                                "Price data is currently unavailable in the system for that date/mandi. "
                                "Inform the user that price data is currently unavailable rather than claiming the mandi did not report prices."
                            ),
                        }
                    else:
                        func_response_payload = {"result": res}

                    response_parts.append(
                        types.Part.from_function_response(
                            name=func_name,
                            response=func_response_payload,
                        )
                    )
                contents.append(
                    types.Content(
                        role="user",
                        parts=response_parts
                    )
                )
            else:
                break

        text_resp = (response.text or "").strip()
        if text_resp.startswith("```json"):
            text_resp = text_resp[7:]
        elif text_resp.startswith("```"):
            text_resp = text_resp[3:]
        if text_resp.endswith("```"):
            text_resp = text_resp[:-3]
        text_resp = text_resp.strip()

        match = re.search(r"\{.*\}", text_resp, re.DOTALL)
        if match:
            parsed = json.loads(match.group(0))
            summary_text = parsed.get("summary_text", text_resp)
            if prototype_reached:
                notice = " [Prototype Notice: The application is currently in pilot/prototype mode. Please start a fresh conversation.]"
                if "prototype" not in summary_text.lower():
                    summary_text = summary_text.rstrip(".") + ". " + notice.strip()
            enriched_data = _enrich_response_distances(parsed.get("data", {}), user_pincode)
            return {
                "language": parsed.get("language", language),
                "summary_text": summary_text,
                "display_type": parsed.get("display_type", "comparison_table"),
                "data": enriched_data,
            }

        fallback_summary = text_resp or "Price data is currently unavailable for this selection. Please try again in a moment."
        if prototype_reached and "prototype" not in fallback_summary.lower():
            fallback_summary = fallback_summary.rstrip(".") + ". Prototype Notice: The application is currently in pilot/prototype mode. Please start a fresh conversation."

        return {
            "language": language,
            "summary_text": fallback_summary,
            "display_type": "range_card",
            "data": {"query": query_text, "raw_text": text_resp},
        }
    except Exception as e:
        err_msg = "Could not fetch price data right now. Please try again in a moment."
        if prototype_reached and "prototype" not in err_msg.lower():
            err_msg += " Prototype Notice: The application is currently in pilot/prototype mode. Please start a fresh conversation."
        return {
            "language": language,
            "summary_text": err_msg,
            "display_type": "range_card",
            "data": {"error": str(e), "query": query_text},
        }


def transcribe_audio(audio_bytes: bytes, mime_type: str) -> Dict[str, str]:
    """
    Transcribe audio bytes using Gemini API, returning JSON with transcript and language ('en', 'kn', 'te', 'ta', 'hi', 'ml').
    """
    api_key = settings.GEMINI_API_KEY
    if not api_key:
        return {"transcript": "", "language": "en"}

    raw_text = ""
    try:
        client = genai.Client(api_key=api_key)
        model_name = getattr(settings, "GEMINI_MODEL", "gemini-3.5-flash-lite")

        audio_part = types.Part.from_bytes(data=audio_bytes, mime_type=mime_type)
        prompt = (
            "Transcribe the given audio verbatim in its spoken language. "
            "Supported languages are English ('en'), Kannada ('kn'), Telugu ('te'), Tamil ('ta'), Hindi ('hi'), and Malayalam ('ml'). "
            "If the speaker mixes languages (e.g., Kannada + English or Hindi + English), set 'language' to whichever language has the majority of spoken words. "
            "Domain context: The audio is about Karnataka APMC agricultural markets and commodities (vegetables, fruits, flowers, grains). "
            "Always normalize commodity and market names to their standard, dictionary-correct spelling in the detected language rather than phonetic approximations (for example: ಬದನೆಕಾಯಿ for Brinjal in Kannada, ಈರುಳ್ಳಿ for Onion, ಟೊಮೆಟೊ for Tomato, ಬೆಂಡೆಕಾಯಿ for Ladies Finger, ಆಲೂಗಡ್ಡೆ for Potato, ಮಲ್ಲಿಗೆ for Jasmine, వంకాయ in Telugu). "
            "Strict script rule:\n"
            "- If 'language' is 'kn', write 'transcript' strictly in Kannada script (ಕನ್ನಡ ಲಿಪಿ).\n"
            "- If 'language' is 'te', write 'transcript' strictly in Telugu script (తెలుగు లిపి).\n"
            "- If 'language' is 'ta', write 'transcript' strictly in Tamil script (தமிழ் எழுத்து).\n"
            "- If 'language' is 'hi', write 'transcript' strictly in Devanagari/Hindi script (देवनागरी).\n"
            "- If 'language' is 'ml', write 'transcript' strictly in Malayalam script (മലയാളം ലിപി).\n"
            "- If 'language' is 'en', write 'transcript' strictly in English (Latin script).\n"
            "Return ONLY a valid JSON object (no markdown fences or extra text) with keys:\n"
            '- "transcript": string\n'
            '- "language": "en" | "kn" | "te" | "ta" | "hi" | "ml"'
        )

        response = client.models.generate_content(
            model=model_name,
            contents=[audio_part, prompt],
            config=types.GenerateContentConfig(
                temperature=0,
            ),
        )

        raw_text = (response.text or "").strip()
        text_resp = raw_text
        if text_resp.startswith("```json"):
            text_resp = text_resp[7:]
        elif text_resp.startswith("```"):
            text_resp = text_resp[3:]
        if text_resp.endswith("```"):
            text_resp = text_resp[:-3]
        text_resp = text_resp.strip()

        match = re.search(r"\{.*\}", text_resp, re.DOTALL)
        if match:
            parsed = json.loads(match.group(0))
            transcript = str(parsed.get("transcript", ""))
            language = str(parsed.get("language", "en")).lower()
            if language not in ("en", "kn", "te", "ta", "hi", "ml"):
                language = "en"
            return {"transcript": transcript, "language": language}

        return {"transcript": raw_text, "language": "en"}
    except Exception as e:
        return {"transcript": raw_text or str(e), "language": "en"}
