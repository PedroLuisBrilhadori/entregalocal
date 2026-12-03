import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class LatLonDto {
  @IsLatitude()
  lat!: number;

  @IsLongitude()
  lon!: number;
}

/** POST /api/v1/rota — route with geometry between waypoints */
export class RotaDto {
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(25)
  @ValidateNested({ each: true })
  @Type(() => LatLonDto)
  waypoints!: LatLonDto[];
}

/** POST /api/v1/matriz — N×N matrix of durations (s) */
export class MatrizDto {
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => LatLonDto)
  pontos!: LatLonDto[];
}

/** POST /api/v1/otimizar — the jewel: send points, get optimal order */
export class OtimizarDto {
  @ValidateNested()
  @Type(() => LatLonDto)
  origem!: LatLonDto;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(24)
  @ValidateNested({ each: true })
  @Type(() => LatLonDto)
  paradas!: LatLonDto[];

  /** 'otima' = exact Held-Karp (≤15 stops); default 'heuristica' */
  @IsIn(['heuristica', 'otima'])
  @IsOptional()
  estrategia?: 'heuristica' | 'otima';

  /** default true: journey ends back at origin (cycle) */
  @IsIn([true, false])
  @IsOptional()
  retornar?: boolean;
}

export class RateLimitDto {
  @IsNumber()
  @IsOptional()
  janelaMs?: number;
}
