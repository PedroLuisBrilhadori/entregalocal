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

/** POST /api/v1/rota — rota com geometria entre waypoints */
export class RotaDto {
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(25)
  @ValidateNested({ each: true })
  @Type(() => LatLonDto)
  waypoints!: LatLonDto[];
}

/** POST /api/v1/matriz — matriz N×N de durações (s) */
export class MatrizDto {
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => LatLonDto)
  pontos!: LatLonDto[];
}

/** POST /api/v1/otimizar — a joia: mande os pontos, receba a ordem ótima */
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

  /** 'otima' = Held-Karp exato (≤15 paradas); default 'heuristica' */
  @IsIn(['heuristica', 'otima'])
  @IsOptional()
  estrategia?: 'heuristica' | 'otima';

  /** default true: jornada termina de volta na origem (ciclo) */
  @IsIn([true, false])
  @IsOptional()
  retornar?: boolean;
}

export class RateLimitDto {
  @IsNumber()
  @IsOptional()
  janelaMs?: number;
}
